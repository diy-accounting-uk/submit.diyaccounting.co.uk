// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/asyncApiServices.js

import { createLogger, context } from "../lib/logger.js";
import { putAsyncRequest, getAsyncRequest } from "../data/dynamoDbAsyncRequestRepository.js";
import {
  getHeader,
  http200OkResponse,
  http202AcceptedResponse,
  http500ServerErrorResponse,
  http504GatewayTimeoutResponse,
} from "../lib/httpResponseHelper.js";
import { ANSWER_NOT_RECEIVED, FILING_RETENTION, filingMayBeWithHmrc, withoutFilingMark } from "./hmrcFiling.js";

const logger = createLogger({ source: "app/services/asyncApiServices.js" });

const INITIAL_POLL_INTERVAL_MS = 100;

/**
 * Runs async processing locally (fire and forget) with flat async/await structure.
 * Used for local development when no SQS queue is configured.
 */
async function runLocalAsyncProcessing({ processor, payload, tableName, requestId, userId }) {
  try {
    const result = await processor(payload);
    logger.info({ message: "Local async processing completed successfully", requestId });

    if (!tableName) return;

    try {
      await complete({ asyncRequestsTableName: tableName, requestId, userSub: userId, result });
    } catch (dbError) {
      logger.error({ message: "Error updating status after local async success", error: dbError.message, requestId });
    }
  } catch (err) {
    logger.error({ message: "Unhandled error in local async processing", error: err.message, userId, requestId });

    if (!tableName) return;

    try {
      await error({ asyncRequestsTableName: tableName, requestId, userSub: userId, error: err });
    } catch (dbError) {
      logger.error({ message: "Error updating status after local async error", error: dbError.message, requestId });
    }
  }
}

const MAX_POLL_INTERVAL_MS = 400;

export class RequestFailedError extends Error {
  constructor(data) {
    super(data?.error || "Request processing failed");
    this.name = "RequestFailedError";
    this.data = data;
  }
}

/** A worker's own failure, which the worker recorded when it stored it. */
class WorkerFailedError extends Error {}

/**
 * Makes the error for a stored failure. A RequestFailedError holds HMRC's answer or a refusal with its
 * own status. A WorkerFailedError is the worker's own failure. A request that never reached the queue
 * has no worker to record its failure, so its error is a plain one, for the caller to record.
 *
 * @param {Object} data - The data stored with the "failed" status.
 * @returns {Error}
 */
export function storedFailureError(stored) {
  const data = withoutFilingMark(stored);
  if (data.hmrcResponse || (data.statusCode && data.statusCode !== 500)) return new RequestFailedError(data);
  const message = data.message || data.error || "Request processing failed";
  return data.neverQueued ? new Error(message) : new WorkerFailedError(message);
}

/**
 * The answer to a poll whose stored failure is not HMRC's: a refusal of our own with its status and
 * message, or 500 for the worker's own failure.
 *
 * @param {Object} params
 * @param {Error} params.error - What the caller caught.
 * @param {Object} params.request - The normalized request object.
 * @param {string} params.requestId - The request ID.
 * @param {Object} params.responseHeaders - Base headers for the response.
 * @returns {Object|null} A Lambda response, or null for HMRC's answer and any error that is not a stored failure.
 */
export function storedFailureAnswer({ error, request, requestId, responseHeaders }) {
  if (error instanceof RequestFailedError && !error.data.hmrcResponse) {
    return respond({ request, requestId, responseHeaders, data: error.data });
  }
  if (error instanceof WorkerFailedError) {
    logger.error({ message: "Answering a request that failed in its worker", error: error.message, requestId });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Internal server error",
      error: error.message,
    });
  }
  return null;
}

/**
 * Whether a call asks for the answer of a request made before it: it names a request and does not say
 * that it is the first call.
 * @param {Object} headers - The request's headers.
 * @returns {boolean}
 */
export function isPoll(headers) {
  return getHeader(headers, "x-initial-request") !== "true" && Boolean(getHeader(headers, "x-request-id"));
}

/**
 * The answer to a poll of a filing that has no record: whether it was filed is not known. A poll never
 * starts a filing, because the request it asks about may have reached HMRC.
 *
 * @param {Object} params
 * @param {Object} params.request - The normalized request object.
 * @param {string} params.requestId - The request ID.
 * @param {Object} params.responseHeaders - Base headers for the response.
 * @returns {Object} A Lambda response.
 */
export function lostFilingAnswer({ request, requestId, responseHeaders }) {
  logger.error({ message: "A poll named a filing that has no record", requestId });
  return http504GatewayTimeoutResponse({
    request,
    headers: { ...responseHeaders, "x-request-id": requestId },
    message: "Submit does not know whether HMRC has this filing.",
    error: { code: ANSWER_NOT_RECEIVED },
  });
}

/**
 * Initiates processing for a request, either synchronously or asynchronously.
 *
 * @param {Object} params - The parameters for initiation.
 * @param {Function} params.processor - The function to perform the actual work.
 * @param {string} params.userId - The user ID.
 * @param {string} params.requestId - The request ID.
 * @param {number} params.waitTimeMs - How long the client is willing to wait synchronously.
 * @param {Object} params.payload - Generic payload to pass to the processor.
 * @param {string} params.tableName - The DynamoDB table name for request tracking.
 * @param {string} params.queueUrl - The SQS queue URL for async processing.
 * @param {number} params.maxWaitMs - The threshold for forced synchronous processing.
 * @returns {Promise<Object|null>} The result if processed synchronously, or null if initiated asynchronously.
 */
export async function initiateProcessing({
  processor,
  userId,
  requestId,
  traceparent,
  correlationId,
  waitTimeMs,
  payload,
  tableName, // = process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME,
  queueUrl, // = process.env.SQS_QUEUE_URL,
  maxWaitMs = 25000,
}) {
  if (tableName) {
    logger.info({ message: "Marking request as processing in DynamoDB", userId, requestId, tableName });
    // Awaited so this write is guaranteed to land before the processor (below) is started.
    // The processor's own completion write targets the same DynamoDB item; if this "processing"
    // write were left unawaited (fire-and-forget) it could reach DynamoDB after a fast processor
    // already wrote "completed"/"failed", silently reverting the item back to "processing" and
    // stranding every future poll on a 202 that never resolves.
    // A request with no record cannot be polled, so an error here stops it before it starts.
    await putAsyncRequest(userId, requestId, "processing", null, tableName);
  }

  // Synchronous path: wait time header is large or no async tracking table is configured
  if (waitTimeMs >= maxWaitMs || !tableName) {
    logger.info({ message: "Executing synchronous processing", userId, requestId, waitTimeMs });
    return await processor(payload);
  }

  // Asynchronous path: start the process and return null immediately (to be followed by poll/wait)
  try {
    if (queueUrl && queueUrl !== "none") {
      logger.info({ message: "Enqueuing async request to SQS", userId, requestId, queueUrl });
      const { SQSClient, SendMessageCommand } = await import("@aws-sdk/client-sqs");
      const endpoint = process.env.AWS_ENDPOINT_URL_SQS || process.env.AWS_ENDPOINT_URL;
      const sqs = new SQSClient({
        region: process.env.AWS_REGION || "eu-west-2",
        ...(endpoint ? { endpoint } : {}),
      });
      await sqs.send(
        new SendMessageCommand({
          QueueUrl: queueUrl,
          MessageBody: JSON.stringify({ userId, requestId, traceparent, correlationId, source: context.get("requestSource"), payload }),
          MessageAttributes: {
            requestId: { DataType: "String", StringValue: requestId },
            userId: { DataType: "String", StringValue: userId },
          },
        }),
      );
      logger.info({ message: "Successfully enqueued async request", requestId });
    } else {
      logger.info({ message: "Starting async processing locally (no SQS queue URL)", userId, requestId });
      // Fire and forget for local development fallback
      runLocalAsyncProcessing({ processor, payload, tableName, requestId, userId });
    }
  } catch (error) {
    logger.error({ message: "Error in async processing initiation", error: error.message, userId, requestId });
    if (tableName) {
      // Awaited for the same reason as the "processing" write above: an unawaited write here
      // can be lost outright if the Lambda freezes once the 202 response is sent, leaving the
      // item stuck in "processing" and every later poll waiting on a "failed" status that never
      // arrives. Nothing else writes to this item in this branch - the enqueue itself failed, so
      // no message ever reached the queue and no processor run will write a competing status.
      try {
        await putAsyncRequest(userId, requestId, "failed", { statusCode: 500, error: error.message, neverQueued: true }, tableName);
      } catch (dbError) {
        logger.error({ message: "Error storing failed request state", error: dbError.message, requestId, tableName });
      }
    }
  }

  return null;
}

/**
 * Polls for the completion of an asynchronous request.
 *
 * @param {Object} params - The parameters for waiting.
 * @param {string} params.userId - The user ID.
 * @param {string} params.requestId - The request ID.
 * @param {number} params.waitTimeMs - Maximum time to poll in milliseconds.
 * @param {string} params.tableName - The DynamoDB table name for request tracking.
 * @returns {Promise<Object|null>} The result data if completed, or null if timeout.
 */
export async function wait({ userId, requestId, waitTimeMs, tableName }) {
  // = process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME
  if (!tableName || waitTimeMs <= 0) {
    return null;
  }

  logger.info({ message: `Waiting for ${waitTimeMs}ms for result to be ready`, userId, requestId });
  const start = Date.now();
  let pollIntervalMs = INITIAL_POLL_INTERVAL_MS;

  while (Date.now() - start < waitTimeMs) {
    let persistedRequest = null;
    try {
      persistedRequest = await getAsyncRequest(userId, requestId, tableName);
    } catch (error) {
      logger.warn({ message: "Error checking request status during wait", error: error.message, requestId });
    }
    if (persistedRequest?.status === "completed") return persistedRequest.data;
    if (persistedRequest?.status === "failed") throw storedFailureError(persistedRequest.data);

    // Sleep for dynamic duration to avoid busy-waiting (with exponential back-off)
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    pollIntervalMs = Math.min(pollIntervalMs * 2, MAX_POLL_INTERVAL_MS);
  }

  return null;
}

/**
 * Checks for the existence and status of a persisted request.
 *
 * @param {Object} params - The parameters for checking.
 * @param {string} params.userId - The user ID.
 * @param {string} params.requestId - The request ID.
 * @param {string} params.tableName - The DynamoDB table name for request tracking.
 * @returns {Promise<Object|null>} The result data if completed, null otherwise.
 */
export async function check({ userId, requestId, tableName }) {
  // = process.env.ASYNC_REQUESTS_DYNAMODB_TABLE_NAME
  if (!tableName) {
    return null;
  }

  logger.info({ message: "Checking persisted request status", requestId, tableName });
  let persistedRequest = null;
  try {
    persistedRequest = await getAsyncRequest(userId, requestId, tableName);
  } catch (error) {
    logger.warn({ message: "Error checking persisted request status", error: error.message, requestId });
  }
  if (persistedRequest?.status === "completed") return persistedRequest.data;
  if (persistedRequest?.status === "failed") throw storedFailureError(persistedRequest.data);

  return null;
}

/**
 * Formats the final HTTP response based on whether data is available.
 *
 * @param {Object} params - The parameters for responding.
 * @param {Object} params.request - The normalized request object.
 * @param {string} params.requestId - The request ID.
 * @param {Object} params.responseHeaders - Base headers for the response.
 * @param {Object} params.data - The result data (if available).
 * @param {string} params.dataKey - Optional key to wrap the data in the response body.
 * @returns {Object} A Lambda-compatible response object (200 OK or 202 Accepted).
 */
export function respond({ request, requestId, responseHeaders, data, dataKey }) {
  if (data) {
    if (data.statusCode && data.statusCode !== 200) {
      const logged = { message: `Returning result with status ${data.statusCode}`, requestId };
      if (data.statusCode >= 500) logger.error(logged);
      else logger.info(logged);
      const { statusCode, ...rest } = data;
      const response = {
        statusCode,
        headers: { ...responseHeaders, "x-request-id": requestId, "x-correlationid": requestId },
      };
      if (statusCode !== 204) {
        response.body = JSON.stringify(rest);
      }
      return response;
    }

    logger.info({ message: "Returning HTTP 200 OK with result", requestId });

    // Ensure data is wrapped in the requested key if specified
    const responseData = dataKey && !Object.prototype.hasOwnProperty.call(data, dataKey) ? { [dataKey]: data } : data;

    return http200OkResponse({
      request,
      headers: { ...responseHeaders, "x-request-id": requestId },
      data: responseData,
    });
  }

  // No data yet: Return HTTP 202 Accepted with location header for client polling
  const locationUrl = `${request.origin}${request.pathname}`;
  logger.info({ message: "Yielding with HTTP 202 Accepted", requestId, location: locationUrl });
  return http202AcceptedResponse({
    request,
    headers: { ...responseHeaders, "x-request-id": requestId, "Retry-After": "5" },
    message: "Request accepted for processing",
    location: locationUrl,
  });
}

/**
 * Marks an asynchronous request as completed with a result.
 *
 * @param {Object} params - The parameters for completion.
 * @param {string} params.asyncRequestsTableName - The DynamoDB table name.
 * @param {string} params.requestId - The request ID.
 * @param {string} params.userSub - The user sub (ID).
 * @param {Object} params.result - The result data to store.
 */
export async function complete({ asyncRequestsTableName, requestId, userSub, result }) {
  logger.info({ message: "Marking async request as completed", requestId, userSub, asyncRequestsTableName });
  await putAsyncRequest(userSub, requestId, "completed", result, asyncRequestsTableName);
}

/**
 * Marks an asynchronous request as failed with an error. An error that holds a result with HMRC's answer
 * stores that result, so a poll gives HMRC's answer.
 *
 * @param {Object} params - The parameters for failure.
 * @param {string} params.asyncRequestsTableName - The DynamoDB table name.
 * @param {string} params.requestId - The request ID.
 * @param {string} params.userSub - The user sub (ID).
 * @param {Object} params.error - The error object or message.
 */
export async function error({ asyncRequestsTableName, requestId, userSub, error }) {
  logger.info({ message: "Marking async request as failed", requestId, userSub, asyncRequestsTableName, error: error.message || error });
  // respond answers a stored result with no status as 200, so a failure always stores one.
  const errorData = error.result?.hmrcResponse
    ? error.result
    : {
        message: error.message || error,
        statusCode: error.statusCode || 500,
        ...(error.answerCode ? { code: error.answerCode } : {}),
        ...(error.data ? { data: error.data } : {}),
      };
  // The mark that a worker's try left with no answer outlives the failure, for a message that comes back later.
  if (filingMayBeWithHmrc()) {
    const marked = { ...errorData, mayBeWithHmrc: true };
    await putAsyncRequest(userSub, requestId, "failed", marked, asyncRequestsTableName, FILING_RETENTION);
    return;
  }
  await putAsyncRequest(userSub, requestId, "failed", errorData, asyncRequestsTableName);
}
