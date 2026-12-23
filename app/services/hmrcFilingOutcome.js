// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/hmrcFilingOutcome.js
// The outcome of one filing to HMRC: sent once, or gone on with from an earlier delivery, and stored for
// a poll. A route that keeps no receipt uses this file alone; hmrcFilingSend.js adds the receipt.

import { HmrcTemporaryError, isRetriedByQueue } from "../lib/sqsWorkerHelper.js";
import * as asyncApiServices from "./asyncApiServices.js";
import { AcceptedFilingError, FilingOutcomeUnknownError, filingMayBeWithHmrc, openedFiling, storedFilingResult } from "./hmrcFiling.js";
import { extractUserFromAuthorizerContext } from "../lib/httpResponseHelper.js";
import { getAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";

/**
 * Send a filing, or give the outcome that an earlier delivery kept after HMRC accepted it.
 * @param {() => Promise<{result: {hmrcResponse: {ok: boolean, status: number}}}>} send
 * @returns {Promise<object>} what send answers
 */
export async function filingOutcome(send) {
  const filing = openedFiling();
  if (filing?.kept.outcome) return filing.kept.outcome;
  let outcome;
  try {
    outcome = await send();
  } catch (error) {
    if (filing?.kept.acceptance) throw new AcceptedFilingError(error);
    throw error;
  }
  // A read has no acceptance to go on from, and its answer is safe to ask for again.
  if (outcome.result.hmrcResponse.ok && filing?.kept.acceptance) await filing.keep({ outcome });
  return outcome;
}

/**
 * Store the result of a worker's filing, which a poll reads.
 * @param {{asyncRequestsTableName: string, requestId: string, userSub: string, result: {hmrcResponse: {ok: boolean, status: number}}}} filed
 * @returns {Promise<object>} the result
 */
export async function storeFilingResult({ asyncRequestsTableName, requestId, userSub, result }) {
  const { ok, status } = result.hmrcResponse;
  // After a try with no answer, no refusal says that HMRC has nothing.
  if (!ok && filingMayBeWithHmrc()) throw new FilingOutcomeUnknownError({ status, retryable: isRetriedByQueue(status) });
  if (!ok && isRetriedByQueue(status)) throw new HmrcTemporaryError(result);
  try {
    await asyncApiServices.complete({ asyncRequestsTableName, requestId, userSub, result });
  } catch (error) {
    throw ok ? new AcceptedFilingError(error) : error;
  }
  return result;
}

/** Send one filing that keeps no receipt. receiptMissing says that HMRC's reference for it was lost with an earlier try. */
export async function sendWithoutReceipt({ send }) {
  const { result } = await filingOutcome(send);
  return openedFiling()?.kept.acceptance?.filedByEarlierTry ? { ...result, receiptMissing: true } : result;
}

/** One message of a worker whose filing keeps no receipt. For a worker with options.filingTableName. */
export async function processWithoutReceipt({ asyncRequestsTableName, requestId, userSub, send }) {
  const result = await sendWithoutReceipt({ send });
  return storeFilingResult({ asyncRequestsTableName, requestId, userSub, result });
}

/**
 * What a poll of a filing reads: the stored request and nothing else. A check of a first call that fails now (a pass
 * that ended, an HMRC sign-in no longer held) says nothing about a filing that may be with HMRC.
 *
 * @param {Object} params
 * @param {object} params.event
 * @param {object} params.request - the normalized request
 * @param {string} params.requestId
 * @param {string} params.tableName - the table that tracks the route's requests
 * @param {boolean} [params.keepsReceipt=true] - false for a route whose filing keeps no receipt
 * @returns {Promise<{answer: object}|{result: object|null}|null>} the response of a filing with no HMRC answer, or the
 *   result for the route to answer from (null while it is under way); null when the call is no poll
 */
export async function polledFiling({ event, request, requestId, tableName, keepsReceipt = true }) {
  if (event?.requestContext?.http?.method === "HEAD" || !asyncApiServices.isPoll(event.headers)) return null;
  const userSub = extractUserFromAuthorizerContext(event)?.sub;
  if (!userSub) return null;
  const responseHeaders = {};
  const stored = await getAsyncRequest(userSub, requestId, tableName);
  if (!stored) return { answer: asyncApiServices.lostFilingAnswer({ request, requestId, responseHeaders }) };
  if (stored.status === "failed" && !stored.data?.hmrcResponse) {
    const { message, statusCode = 500, code } = stored.data ?? {};
    const data = statusCode === 500 ? { statusCode, message: "Internal server error" } : { statusCode, message, ...(code ? { code } : {}) };
    return { answer: asyncApiServices.respond({ request, requestId, responseHeaders, data }) };
  }
  const result = storedFilingResult(stored);
  if (keepsReceipt || !result) return { result };
  // An acceptance whose later steps did not end has no receipt to miss here, and only a lost reference to say.
  const referenceLost = stored.status === "completed" ? result.receiptMissing : stored.data.acceptance?.filedByEarlierTry;
  return { result: { ...result, receiptMissing: referenceLost ? true : undefined } };
}
