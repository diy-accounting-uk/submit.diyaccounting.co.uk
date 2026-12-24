// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/functions/hmrc/hmrcCtReturnPost.js
// Builds the Company Tax Return (CT600, computations and accounts), signs it with its IRmark and
// posts it to HMRC's Transaction Engine. The Government Gateway user ID and password the user
// types go into the message's IDAuthentication only, are never logged or stored, and are dropped
// once this call returns. HMRC answers with an acknowledgement; the GET Lambda polls for the result.

import { createLogger, context } from "../../lib/logger.js";
import { HttpTimeoutError } from "../../lib/httpFetch.js";
import {
  extractRequest,
  parseRequestBody,
  buildValidationError,
  http200OkResponse,
  http201CreatedResponse,
  http409ConflictResponse,
  http422UnprocessableEntityResponse,
  http500ServerErrorResponse,
  http502BadGatewayResponse,
  getHeader,
} from "../../lib/httpResponseHelper.js";
import { PRODUCT_VERSION } from "../../lib/productVersion.js";
import { validateEnv } from "../../lib/env.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import {
  enforceCtBundles,
  clientAuthorisationMessage,
  refuseJointFilingWhenNotEnabled,
  refuseRevisionWhenNotEnabled,
} from "../../services/ctClientScope.js";
import { fillRegisteredOffice } from "../../services/registeredOfficeFill.js";
import { extractAndValidateCtReturnParameters, buildCtReturnDocuments, boxesThatDiffer } from "../../services/hmrcCtReturnRequest.js";
import {
  buildCt600SubmissionRequest,
  assertCtMessageWithinLimit,
  CtMessageTooLargeError,
  parseTransactionEngineResponse,
  postToTransactionEngine,
  getTransactionEngineSubmissionUrl,
  redactGatewayCredentials,
  CT600_CLASS,
} from "../../services/hmrcTransactionEngine.js";
import { CT_RETURN_KIND } from "../../services/ctReturnKind.js";
import {
  findHeldCtSubmission,
  ctPendingRetention,
  ctPendingLockUntil,
  ctRefusalEvent,
  describeCtRefusal,
  CT_RETURN_ACTIVITY_ID,
} from "../../services/hmrcCtSubmissionStatus.js";
import {
  putAsyncRequest,
  claimSubmissionLock,
  holdSubmissionLock,
  releaseSubmissionLock,
  ctReturnLockId,
} from "../../data/dynamoDbAsyncRequestRepository.js";
import { putPendingCtReturn } from "../../data/dynamoDbCtPendingReturnRepository.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { initializeSalt } from "../../services/subHasher.js";
import {
  readJointFilingId,
  jointFilingFields,
  amendedFields,
  sanitiseFormRequest,
  formRequestFields,
  longPeriodRecord,
  longPeriodFields,
} from "../../services/jointFiling.js";
import { refuseWhenOutOfTokens } from "../../services/tokenEnforcement.js";
import { listUserReceipts } from "../../data/dynamoDbReceiptRepository.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcCtReturnPost.js" });

const PRODUCT_NAME = "DIY Accounting Submit";
const DEFAULT_POLL_INTERVAL_SECONDS = 10;

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/ct/return", ingestHandler);
  registerLambdaRoute(app, "head", "/api/v1/hmrc/ct/return", ingestHandler);
}
/* v8 ignore stop */

// The request stored before a send is only needed until a poll or the scheduled check has read it.
const SENDING_RETENTION = { days: 2 };

// HMRC has the return, so nothing here stops its answer: the pending request that the polls read, and the marker of the
// scheduled check. When the request cannot be stored, the marker names the one stored before the send, and the first
// poll or check that asks for the return makes the pending request from it.
async function recordPendingReturn({
  userSub,
  clientId,
  requestId,
  correlationId,
  transactionId,
  sentAt,
  returnToSend,
  acknowledged,
  asyncRequestsTableName,
}) {
  let sent;
  try {
    const pending = { ...returnToSend, ...acknowledged };
    await putAsyncRequest(userSub, correlationId, "pending", pending, asyncRequestsTableName, ctPendingRetention(sentAt));
  } catch (error) {
    logger.error({
      message: "The pending request of a Company Tax Return that HMRC has could not be stored",
      hmrcCorrelationId: correlationId,
      error: error.message,
    });
    sent = { requestId, acknowledged };
    await recordSubmissionFailure({
      failure: "pending-return-not-recorded",
      summary: "HMRC has a Company Tax Return whose pending request is not stored",
      userSub,
      clientId,
      detail: { correlationId, transactionId },
    });
  }
  await handToScheduledCheck({ correlationId, userSub, sentAt, sent });
}

// The scheduled status check asks HMRC for the answer when no page is open. HMRC has the return by
// the time this runs, so a failure here is logged and the page's own poll still records the answer.
async function handToScheduledCheck({ correlationId, userSub, sentAt, sent }) {
  try {
    await putPendingCtReturn({ correlationId, userSub, sentAt, sent });
  } catch (error) {
    logger.error({
      message: "The scheduled status check could not be given this Company Tax Return",
      hmrcCorrelationId: correlationId,
      error: error.message,
    });
  }
}

async function recordSubmissionFailure({ failure, summary, userSub, detail = {}, clientId }) {
  await publishActivityFailureEvent({
    event: "hmrc-ct-return-failed",
    summary,
    failure,
    userSub,
    clientId,
    actor: resolveActorClass(),
    detail,
  });
}

// HMRC answered the send with its errors. The filer's own Government Gateway details are theirs to correct, so their
// refusal is a 422; any other refusal is a 502.
async function answerRefusedSubmission({ parsed, transactionId, userSub, clientId, request, responseHeaders }) {
  const errors = [...parsed.errors, ...parsed.businessErrors];
  await recordSubmissionFailure({ ...ctRefusalEvent(parsed.errors), userSub, clientId, detail: { errors } });
  const message = (clientId && clientAuthorisationMessage(errors)) || "HMRC did not acknowledge the Company Tax Return";
  if (describeCtRefusal(parsed.errors).filersOwnDetails) {
    return http422UnprocessableEntityResponse({
      request,
      headers: { ...responseHeaders },
      data: { message, transactionId, errors },
    });
  }
  return http502BadGatewayResponse({
    request,
    headers: { ...responseHeaders },
    message,
    error: { transactionId, errors },
  });
}

// Part 2 of a long period of account files only after part 1 of the same filing and period of
// account is accepted: a receipt exists only for an accepted return, and the user's receipts are
// the ones their own sub filed, so part 1 was charged to this account.
async function firstReturnAccepted({ userSub, clientId, longPeriod, periodStart, periodEnd }) {
  const receipts = await listUserReceipts(userSub, clientId);
  return receipts.some(
    (receipt) =>
      receipt.kind === CT_RETURN_KIND &&
      receipt.longPeriod?.filingId === longPeriod.filingId &&
      receipt.longPeriod.part === 1 &&
      receipt.longPeriod.periodOfAccountStart === periodStart &&
      receipt.longPeriod.periodOfAccountEnd === periodEnd,
  );
}

// Return 2 of a long period of account files only after return 1 is accepted. Answers the refusal,
// or null when the return may go on.
async function refuseSecondReturnBeforeFirst({ userSub, clientId, returnRequest, request, responseHeaders }) {
  const { longPeriod } = returnRequest;
  if (longPeriod?.part !== 2) return null;
  const accepted = await firstReturnAccepted({
    userSub,
    clientId,
    longPeriod,
    periodStart: returnRequest.figures.periodStart,
    periodEnd: returnRequest.figures.periodEnd,
  });
  if (accepted) return null;
  return http409ConflictResponse({
    request,
    headers: { ...responseHeaders },
    message: "Return 2 of 2 files after return 1 of 2 is accepted. Send return 1 first.",
    error: { code: "LONG_PERIOD_FIRST_RETURN_NOT_ACCEPTED", filingId: longPeriod.filingId },
  });
}

// One Company Tax Return per company and period at a time: a second request while one is being
// sent, is pending at HMRC or has been accepted is refused with 409 before it takes a token, so
// HMRC never gets the twin. Answers the refusal, or null when this request now holds the lock.
async function refuseWhileReturnInProgress({ lock, request, responseHeaders }) {
  const claim = await claimSubmissionLock(lock.userSub, lock.lockId, lock.requestId, lock.tableName);
  if (claim.claimed) {
    lock.claimed = true;
    return null;
  }
  return http409ConflictResponse({
    request,
    headers: { ...responseHeaders },
    message: "A Company Tax Return for this company and period is already with HMRC, or on its way. Nothing more has been sent.",
    error: { code: "CT_RETURN_IN_PROGRESS", reference: claim.heldBy },
  });
}

// HMRC has the return, so its lock holds while the answer is pending, under the reference the status checks know. The
// claim is given up only once the hold is stored: when it cannot be, the claim stands and the next status poll takes the
// hold from it. An amendment's lock covers only its send.
async function holdLockWhilePending({ lock, amended, correlationId, sentAt }) {
  if (amended) {
    lock.outcomeUnknown = false;
    return;
  }
  try {
    lock.kept = await holdSubmissionLock(
      lock.userSub,
      lock.lockId,
      lock.requestId,
      { holder: correlationId, lockedUntil: ctPendingLockUntil(sentAt) },
      lock.tableName,
    );
    lock.outcomeUnknown = false;
  } catch (error) {
    logger.error({
      message: "The lock of a Company Tax Return that HMRC has could not be held; its claim stands until a status poll holds it",
      hmrcCorrelationId: correlationId,
      error: error.message,
    });
  }
}

// HTTP request/response, aware Lambda ingestHandler function. A lock the filing claimed and did
// not keep is given back when nothing reached HMRC, or the return is an amendment HMRC has. A send
// whose outcome is unknown keeps its claim until the claim's hold runs out, so a resend cannot
// follow at once a return HMRC may hold.
export async function ingestHandler(event) {
  const lock = { claimed: false, kept: false, outcomeUnknown: false };
  try {
    return await fileCtReturn(event, lock);
  } finally {
    if (lock.claimed && !lock.kept && !lock.outcomeUnknown) {
      await releaseSubmissionLock(lock.userSub, lock.lockId, lock.requestId, lock.tableName);
    }
  }
}

async function fileCtReturn(event, lock) {
  await initializeSalt();
  validateEnv(["COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME", "HMRC_CT_VENDOR_ID"]);

  const { request, requestId } = extractRequest(event);
  const responseHeaders = { "Content-Type": "application/json" };

  const clientId = parseRequestBody(event)?.clientId || undefined;
  const enforcement = await enforceCtBundles(event, request, clientId);
  if (enforcement.refusal) return enforcement.refusal;
  const { userSub, client, bundleIds } = enforcement;
  const revisionRefusal = refuseRevisionWhenNotEnabled(event, request, parseRequestBody(event)?.revision != null);
  if (revisionRefusal) return revisionRefusal;

  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({ request, headers: { ...responseHeaders }, data: {} });
  }

  const requestBody = parseRequestBody(event);
  const carriesJointFilingId = requestBody?.jointFilingId !== undefined && requestBody?.jointFilingId !== null;
  const jointRefusal = await refuseJointFilingWhenNotEnabled(event, request, carriesJointFilingId, bundleIds);
  if (jointRefusal) return jointRefusal;

  const errorMessages = [];
  const returnRequest = extractAndValidateCtReturnParameters(event, errorMessages, { client });
  const jointFilingId = readJointFilingId(requestBody, errorMessages);
  const formRequest = sanitiseFormRequest(requestBody);
  if (errorMessages.length === 0) await fillRegisteredOffice(returnRequest.accounts, errorMessages);
  if (errorMessages.length > 0) {
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  const { longPeriod } = returnRequest;
  const secondBeforeFirst = await refuseSecondReturnBeforeFirst({ userSub, clientId, returnRequest, request, responseHeaders });
  if (secondBeforeFirst) return secondBeforeFirst;

  let documents;
  try {
    documents = buildCtReturnDocuments(returnRequest);
  } catch (error) {
    logger.warn({ message: "Company Tax Return documents could not be built", error: error.message });
    return buildValidationError(request, [error.message], responseHeaders);
  }

  const differingBoxes = boxesThatDiffer(returnRequest.reviewedBoxes, documents.boxes);
  if (differingBoxes.length > 0) {
    return http409ConflictResponse({
      request,
      headers: { ...responseHeaders },
      message: `The figures changed after you reviewed them (box ${differingBoxes.join(", box ")}). Review the return again before you file it.`,
      error: { differingBoxes },
    });
  }

  Object.assign(lock, {
    userSub,
    requestId,
    tableName: process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME,
    // The return's own accounting period (boxes 30 and 35), as its settled lock is named: the two
    // returns of a period of account over 12 months hold different locks.
    lockId: ctReturnLockId({
      utr: returnRequest.utr,
      periodStart: documents.boxes[30],
      periodEnd: documents.boxes[35],
      amended: Boolean(returnRequest.amended),
    }),
  });
  const inProgress = await refuseWhileReturnInProgress({ lock, request, responseHeaders });
  if (inProgress) return inProgress;

  // Return 2 of a long period of account costs no token: return 1 took the one token for the pair.
  if (longPeriod?.part !== 2) {
    const tokenRefusal = await refuseWhenOutOfTokens({
      request,
      headers: responseHeaders,
      userId: userSub,
      activityId: CT_RETURN_ACTIVITY_ID,
    });
    if (tokenRefusal) {
      await recordSubmissionFailure({
        failure: "tokens-exhausted",
        summary: "HMRC Company Tax Return blocked: submission allowance used up",
        userSub,
        clientId,
      });
      return tokenRefusal;
    }
  }

  // Forwarded so the simulator's Gov-Test-Scenario handling can be driven from the page's
  // developer-mode field; HMRC's services ignore headers they do not know.
  const govTestScenario = getHeader(event.headers, "Gov-Test-Scenario");
  const gatewayTest = process.env.HMRC_CT_GATEWAY_TEST === "true";
  const asyncRequestsTableName = process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;

  // What the failure event names once HMRC has the return.
  const sentReference = {};
  try {
    const { xml, irmark, transactionId } = buildCt600SubmissionRequest({
      senderId: returnRequest.gatewayUserId,
      password: returnRequest.gatewayPassword,
      utr: returnRequest.utr,
      vendorId: process.env.HMRC_CT_VENDOR_ID,
      productName: PRODUCT_NAME,
      productVersion: PRODUCT_VERSION,
      irEnvelopeXml: documents.irEnvelopeXml,
      gatewayTest,
    });
    assertCtMessageWithinLimit(xml);
    logger.info({
      message: "HMRC Transaction Engine CT600 submission request",
      transactionId,
      requestXml: redactGatewayCredentials(xml.replace(/<EncodedInlineXBRLDocument[^>]*>[^<]*<\/EncodedInlineXBRLDocument>/g, "")),
    });

    const submissionUrl = getTransactionEngineSubmissionUrl({ gatewayTest });
    const extraHeaders = govTestScenario ? { "Gov-Test-Scenario": govTestScenario } : {};
    const attemptedAt = new Date();
    const returnToSend = {
      kind: CT_RETURN_KIND,
      irmark: irmark.base32,
      utr: returnRequest.utr,
      ...(clientId ? { clientId } : {}),
      // The reader's language choice, so the emails about the return are in it.
      ...(getHeader(event.headers, "X-Site-Language") === "cy" ? { language: "cy" } : {}),
      gatewayTest,
      messageClass: CT600_CLASS,
      ...jointFilingFields(jointFilingId),
      ...longPeriodFields(longPeriod && longPeriodRecord(longPeriod, returnRequest.figures.periodStart, returnRequest.figures.periodEnd)),
      ...amendedFields(returnRequest.amended),
      ...formRequestFields(formRequest),
      filed: {
        boxes: documents.boxes,
        ct600a: documents.ct600a,
        computationsIxbrl: documents.computationsIxbrl,
        accountsIxbrl: documents.accountsIxbrl,
      },
    };
    // Stored before the send, so a return that HMRC takes is never only in this call: a return that cannot be stored
    // does not go, and one whose pending request fails to store is found from here by its marker.
    await putAsyncRequest(userSub, requestId, "sending", returnToSend, asyncRequestsTableName, SENDING_RETENTION);
    let parsed;
    lock.outcomeUnknown = true;
    try {
      const engineResponse = await postToTransactionEngine(submissionUrl, xml, extraHeaders);
      if (engineResponse.status >= 500) throw new Error(`HTTP ${engineResponse.status}`);
      parsed = parseTransactionEngineResponse(engineResponse.data);
    } catch (error) {
      // No reply, or one that cannot be read: the Transaction Engine may still hold the submission.
      logger.warn({
        message: "No usable reply to the Company Tax Return submission; asking the Transaction Engine what it holds",
        transactionId,
        timedOut: error instanceof HttpTimeoutError,
      });
    }

    let correlationId = parsed?.correlationId;
    const pollIntervalSeconds = parsed?.pollIntervalSeconds ?? DEFAULT_POLL_INTERVAL_SECONDS;
    let pollUrl = parsed?.responseEndPoint ? new URL(parsed.responseEndPoint, submissionUrl).href : undefined;
    const acknowledged = parsed?.qualifier === "acknowledgement" && Boolean(correlationId);

    if (!parsed) {
      const held = await findHeldCtSubmission({
        senderId: returnRequest.gatewayUserId,
        password: returnRequest.gatewayPassword,
        submissionUrl,
        gatewayTest,
        transactionId,
        attemptedAt,
        waitSeconds: DEFAULT_POLL_INTERVAL_SECONDS,
        extraHeaders,
      });
      if (held.state !== "held") {
        const notReceived = held.state === "not-received";
        lock.outcomeUnknown = !notReceived;
        await recordSubmissionFailure({
          failure: notReceived ? "transaction-engine-submission-not-received" : "transaction-engine-submission-unconfirmed",
          summary: notReceived
            ? "HMRC Company Tax Return not received by the Transaction Engine"
            : "HMRC Company Tax Return reply lost and the Transaction Engine did not confirm",
          userSub,
          clientId,
          detail: { transactionId },
        });
        return http502BadGatewayResponse({
          request,
          headers: { ...responseHeaders },
          message: notReceived
            ? "HMRC did not receive the Company Tax Return. Nothing was filed, so you can file it again."
            : "We could not confirm whether HMRC received the Company Tax Return. Do not file it again yet. Contact support with the reference in this message.",
          error: { transactionId, submissionStatus: held.state },
        });
      }
      correlationId = held.correlationId;
      // The DATA_RESPONSE names no poll end point, so the follow-on messages go to the submission end point.
      pollUrl = submissionUrl;
    } else if (!acknowledged) {
      lock.outcomeUnknown = false;
      return answerRefusedSubmission({ parsed, transactionId, userSub, clientId, request, responseHeaders });
    }

    context.set("hmrcCorrelationId", correlationId);
    Object.assign(sentReference, { correlationId, transactionId });
    const sentAt = new Date();
    // Before anything below can fail and give the lock back.
    await holdLockWhilePending({ lock, amended: returnRequest.amended, correlationId, sentAt });
    await recordPendingReturn({
      userSub,
      clientId,
      requestId,
      correlationId,
      transactionId,
      sentAt,
      returnToSend,
      acknowledged: {
        pollUrl,
        pollIntervalSeconds,
        nextPollAt: new Date(Date.now() + pollIntervalSeconds * 1000).toISOString(),
        ...(lock.outcomeUnknown ? { lockClaimedBy: requestId } : {}),
      },
      asyncRequestsTableName,
    });

    await publishActivityEvent({
      event: "hmrc-ct-return-submitted",
      summary: "HMRC Company Tax Return submitted",
      userSub,
      clientId,
      // No receipt exists until HMRC accepts the return; the accepted event carries its id.
      detail: {
        outcome: "success",
        activityId: CT_RETURN_ACTIVITY_ID,
        hmrcStatus: acknowledged ? "acknowledgement" : "held",
        correlationId,
        irmark: irmark.base32,
        transactionId,
      },
    });

    return http201CreatedResponse({
      request,
      headers: { ...responseHeaders },
      data: { correlationId, transactionId, irmark: irmark.base32, pollIntervalSeconds },
    });
  } catch (error) {
    if (error instanceof CtMessageTooLargeError) {
      logger.warn({ message: "Company Tax Return message over the size HMRC accepts, nothing sent" });
      return buildValidationError(request, [error.message], responseHeaders);
    }
    // The submission carries the typed Gateway password, so nothing read from the error is
    // logged: an error's message, stack or fields can quote the document that failed.
    logger.error({
      message: "Unexpected error submitting the Company Tax Return",
      timedOut: error instanceof HttpTimeoutError,
    });
    await recordSubmissionFailure({
      failure: "internal-error",
      summary: "HMRC Company Tax Return submission failed unexpectedly",
      userSub,
      clientId,
      detail: sentReference,
    });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Internal server error",
    });
  }
}
