// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-87 Process SQS message batches in Lambda workers
// - **Use when:** an SQS-triggered Lambda must handle each record's failure independently instead of failing the whole batch.
// - **Does:** sqsWorkerHelper.js orchestrates a Lambda's SQS-triggered batch processing. processSqsRecords handles per-record errors so one bad message does not fail the whole batch.
// - **Run:** no command; see Does and Entry
// - **Entry:** `app/lib/sqsWorkerHelper.js:processSqsRecords`; `app/lib/sqsWorkerHelper.js:isRetryableError`
// - **Files:** app/lib/sqsWorkerHelper.js
// - **Keywords:** sqs, batch processing, partial batch failure, lambda worker, retryable error
// @end-capability

// app/lib/sqsWorkerHelper.js
// Shared helpers for SQS worker Lambda handlers

import { validateEnv } from "./env.js";
import { context } from "./logger.js";
import { initializeSalt } from "../services/subHasher.js";
import { warmOperators } from "./operators.js";
import * as asyncApiServices from "../services/asyncApiServices.js";
import { AcceptedFilingError, closeFiling, filingMayBeWithHmrc, openFiling, sendFiling } from "../services/hmrcFiling.js";

/** HMRC's statuses that say it could not take the request now, and that a worker's queue tries again. */
const HMRC_TEMPORARY_STATUSES = [429, 503, 504];

/**
 * Whether the queue sends this HMRC answer's request again, so that its failure is recorded once, on
 * the last try. False outside a worker, where the answer is final.
 * @param {number} status - HMRC's status
 * @returns {boolean}
 */
export function isRetriedByQueue(status) {
  return Boolean(context.get("sqsWorker")) && HMRC_TEMPORARY_STATUSES.includes(status);
}

/**
 * HMRC could not take the request now. It holds the result a poll reads, with HMRC's answer in it, for
 * the last try to store.
 */
export class HmrcTemporaryError extends Error {
  /** @param {{hmrcResponse: {status: number}}} result */
  constructor(result) {
    super(`HMRC temporary error ${result.hmrcResponse.status}`);
    this.name = "HmrcTemporaryError";
    this.result = result;
  }
}

/**
 * Determine if an error is retryable (transient) or terminal.
 * @param {Error} error
 * @returns {boolean}
 */
export function isRetryableError(error) {
  // Explicitly marked retryable HMRC errors
  if (error.message?.includes("HMRC temporary error")) return true;

  // The AWS SDK marks a throttle or a passing fault this way
  if (error.$retryable) return true;

  // Fetch timeout
  if (error.name === "AbortError") return true;

  // Standard Node.js network errors
  const retryableCodes = ["ECONNRESET", "ETIMEDOUT", "ENOTFOUND", "ESOCKETTIMEDOUT", "ECONNREFUSED", "EHOSTUNREACH"];
  if (error.code && retryableCodes.includes(error.code)) return true;

  // DynamoDB throughput or other transient AWS errors might have retryable: true
  if (error.retryable) return true;

  return false;
}

/**
 * Raised when an SQS record's body can't even be parsed, or is missing the ids needed to
 * process it. Always re-thrown for SQS redelivery regardless of a caller's error policy -
 * there is nowhere to persist a terminal outcome for a record we can't identify.
 */
class SqsRecordParseError extends Error {}

/**
 * The queue's maxReceiveCount, which a worker whose event source reports batch item failures is
 * given as SQS_MAX_RECEIVE_COUNT; undefined for a worker whose event source does not.
 * @returns {number|undefined}
 */
function maxReceiveCountReported() {
  const value = Number.parseInt(process.env.SQS_MAX_RECEIVE_COUNT ?? "", 10);
  return Number.isInteger(value) && value > 0 ? value : undefined;
}

function receiveCountOf(record) {
  return Number.parseInt(record.attributes?.ApproximateReceiveCount ?? "", 10);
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
  const { ok, status } = result.hmrcResponse;
  if (!ok && isRetriedByQueue(status)) {
    // After a try with no answer, HMRC's "not now" does not say that HMRC has nothing.
    if (filingMayBeWithHmrc()) throw new Error(`HMRC temporary error ${status} after a try with no answer`);
    throw new HmrcTemporaryError(result);
  }
  try {
    await asyncApiServices.complete({ asyncRequestsTableName, requestId, userSub, result });
  } catch (error) {
    throw ok ? new AcceptedFilingError(error) : error;
  }
  return result;
}

function openFilingOf(record, { userId, requestId, filingTableName, maxReceiveCount }) {
  const receiveCount = receiveCountOf(record);
  return openFiling({
    userId,
    requestId,
    tableName: filingTableName,
    isRetry: receiveCount > 1,
    isLastTry: Boolean(maxReceiveCount) && receiveCount >= maxReceiveCount,
  });
}

// Returns when the record goes back to the queue as a batch item failure. Throws the error when the
// queue does not take one, and on the last receive, after onTerminalError has stored the failure.
async function handBackOrThrow(error, { record, maxReceiveCount, logger, onTerminalError, ids }) {
  const { requestId } = ids;
  if (!maxReceiveCount) {
    logger.warn({ message: "Transient error in worker, re-throwing for SQS retry", error: error.message, requestId });
    throw error;
  }
  const receiveCount = receiveCountOf(record);
  const logged = { error: error.message, requestId, messageId: record.messageId, maxReceiveCount };
  if (!Number.isInteger(receiveCount)) {
    logger.error({ message: "Transient error on a record with no receive count, re-throwing", ...logged });
    throw error;
  }
  if (receiveCount < maxReceiveCount) {
    logger.warn({ message: "Transient error in worker, handing the record back for SQS retry", ...logged, receiveCount });
    return;
  }
  logger.error({ message: "Transient error on the record's last receive, re-throwing", ...logged, receiveCount });
  // An accepted filing is no failure: its request keeps what is known, and a poll gets no wrong answer.
  if (!(error instanceof AcceptedFilingError)) await onTerminalError(error, ids);
  throw error;
}

/**
 * Run the per-record loop every SQS worker Lambda repeats: env validation, salt
 * initialisation, JSON body parsing, id extraction, AsyncLocalStorage context, and error
 * handling.
 *
 * @param {Object} event - the Lambda SQS event ({ Records: [...] })
 * @param {Object} options
 * @param {string[]} options.requiredEnv - env vars checked with validateEnv() before any record runs
 * @param {Object} options.logger - the caller's logger (keeps each handler's own `source` binding)
 * @param {"rethrow"|"classify"} options.errorPolicy - what a record's error does:
 *   - "rethrow": always re-throw, so SQS retries or DLQs the message. For callers whose
 *     processor already persists its own outcome and leaves nothing that could get stuck in a
 *     half-finished state.
 *   - "classify": a retryable error (isRetryableError) is handed back to SQS for another try; a
 *     terminal error goes to options.onTerminalError instead and the loop moves on. For callers
 *     polled for an async result, where a terminal error must be recorded rather than retried
 *     forever. Where SQS_MAX_RECEIVE_COUNT is set, the record goes back as a batch item failure,
 *     logged as a warning, until its last receive, which goes to options.onTerminalError and then
 *     re-throws so the Lambda errors alarm counts it; without it a retryable error re-throws on every receive.
 * @param {string} [options.userContextKey="userSub"] - AsyncLocalStorage key (and log field
 *   name) the extracted user id is stored under; some callers read it back as "userId"
 * @param {(payload: any, ids: {userId: string, requestId: string, traceparent: string, correlationId: string}) => Promise<void>} options.processRecord
 *   - the caller's business logic for one record, including any success/failure persistence
 * @param {(error: Error, ids: {userId: string, requestId: string, traceparent: string, correlationId: string, payload: any}) => Promise<void>} [options.onTerminalError]
 *   - called for a terminal error, and for a retryable one on the last receive, under the "classify" policy, after logging; required when errorPolicy is "classify"
 * @param {string} [options.filingTableName] - for a worker that files with HMRC, the table that tracks its requests:
 *   a message delivered again goes on from what the delivery before it stored
 * @returns {Promise<{batchItemFailures: Array<{itemIdentifier: string}>}|undefined>} the records SQS is to try
 *   again, or nothing when every record is done (Lambda reads no answer as the whole batch done)
 */
export async function processSqsRecords(
  event,
  { requiredEnv, logger, errorPolicy, userContextKey = "userSub", processRecord, onTerminalError, filingTableName },
) {
  await initializeSalt();
  validateEnv(requiredEnv);

  logger.info({ message: "SQS Worker entry", recordCount: event.Records?.length });

  const maxReceiveCount = maxReceiveCountReported();
  const batchItemFailures = [];

  for (const record of event.Records || []) {
    let userId;
    let requestId;
    let traceparent;
    let correlationId;
    let payload;
    try {
      let body;
      try {
        body = JSON.parse(record.body);
      } catch (parseError) {
        throw new SqsRecordParseError(`Failed to parse SQS message body: ${parseError.message}`);
      }
      userId = body.userId;
      requestId = body.requestId;
      traceparent = body.traceparent;
      correlationId = body.correlationId;
      payload = body.payload;

      if (!requestId || !userId) {
        logger.error({
          message: "SQS Message missing userId or requestId",
          recordId: record.messageId,
          hasUserId: Boolean(userId),
          hasRequestId: Boolean(requestId),
        });
        continue;
      }

      if (!context.getStore()) {
        context.enterWith(new Map());
      }
      context.set("sqsWorker", true);
      context.set("requestId", requestId);
      context.set("traceparent", traceparent);
      context.set("correlationId", correlationId);
      // The request's source travels with the message; a message without one is from an older sender.
      context.set("requestSource", body.source || "other");
      if (userId) context.set(userContextKey, userId);
      // The caller's email travels in the payload because a worker invocation has an empty context;
      // resolveActorClass() reads it to class the worker's recorded calls as customer, test or synthetic.
      // It is set for every record, so a record without one does not inherit the previous record's.
      context.set("userEmail", body.payload?.userEmail || null);
      // A worker's container may not have loaded the operator list yet, and the synchronous actor
      // check reads an operator's email as a customer's until it has.
      if (body.payload?.userEmail) await warmOperators();

      logger.info({ message: "Processing SQS message", [userContextKey]: userId, requestId, messageId: record.messageId });

      if (filingTableName && !(await openFilingOf(record, { userId, requestId, filingTableName, maxReceiveCount }))) {
        logger.info({ message: "An earlier delivery finished this filing", requestId, messageId: record.messageId });
        continue;
      }

      await processRecord(body.payload, { userId, requestId, traceparent, correlationId });
    } catch (error) {
      if (error instanceof SqsRecordParseError) {
        logger.error({ message: "Re-throwing malformed SQS record for redelivery", error: error.message, messageId: record.messageId });
        throw error;
      }

      if (errorPolicy === "rethrow") {
        logger.error({
          message: "Error processing SQS message",
          error: error.message,
          stack: error.stack,
          messageId: record.messageId,
          [userContextKey]: userId,
          requestId,
        });
        throw error;
      }

      if (isRetryableError(error)) {
        const ids = { userId, requestId, traceparent, correlationId, payload };
        await handBackOrThrow(error, { record, maxReceiveCount, logger, onTerminalError, ids });
        batchItemFailures.push({ itemIdentifier: record.messageId });
        continue;
      }

      logger.error({
        message: "Terminal error processing SQS message",
        error: error.message,
        stack: error.stack,
        messageId: record.messageId,
        [userContextKey]: userId,
        requestId,
      });
      await onTerminalError(error, { userId, requestId, traceparent, correlationId, payload });
      // Do not re-throw terminal errors to avoid infinite SQS retry loops
    } finally {
      if (filingTableName && context.getStore()) closeFiling();
    }
  }
  return batchItemFailures.length > 0 ? { batchItemFailures } : undefined;
}
