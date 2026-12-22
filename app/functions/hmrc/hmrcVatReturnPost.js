// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability HMRC-01 Submit a VAT return
// - **Use when:** a customer must file a 9-box or legacy VAT return with HMRC for a period.
// - **Does:** hmrcVatReturnPost.js's ingestHandler resolves the HMRC period key and posts the return through the async SQS worker submitVat. It records a DynamoDB receipt, publishes activity events, and blocks resubmission of a filed period.
// - **Run:** `POST /api/v1/hmrc/vat/return`
// - **Entry:** `app/functions/hmrc/hmrcVatReturnPost.js:ingestHandler`; `app/functions/hmrc/hmrcVatReturnPost.js:submitVat`
// - **Files:** app/functions/hmrc/hmrcVatReturnPost.js, app/unit-tests/functions/hmrcVatReturnPost.test.js, app/unit-tests/functions/hmrcVatReturnPost.activity.test.js, app/unit-tests/functions/hmrcVatReturnPost.worker.test.js, app/system-tests/hmrcVatJourney.system.test.js, app/system-tests/hmrcVatScenarios.system.test.js, app/system-tests/vatValidation.test.js, behaviour-tests/postVatReturn.behaviour.test.js, behaviour-tests/postVatReturnFraudPreventionHeaders.behaviour.test.js, behaviour-tests/vatSchemes.behaviour.test.js, behaviour-tests/vatValidation.behaviour.test.js, behaviour-tests/submitVat.behaviour.test.js, behaviour-tests/steps/behaviour-hmrc-vat-steps.js, web/public/hmrc/vat/submitVat.html, web/unit-tests/vatFlow.frontend.test.js, web/public/prefetch/prefetch-hmrc-vat-return-head.js
// - **Keywords:** vat return, submit vat, mtd vat, 9-box, period key, vat obligations, submitvat worker, vat scheme, fraud prevention headers, receipt
// - **Related:** HMRC-03, HMRC-07, HMRC-22, HMRC-25
// @end-capability

// app/functions/hmrcVatReturnPost.js

import { grantAccessTokenFromEvent } from "../../lib/mcpHmrcGrantAccess.js";
import { createLogger, context } from "../../lib/logger.js";
import {
  extractRequest,
  http200OkResponse,
  parseRequestBody,
  buildValidationError,
  http401UnauthorizedResponse,
  http403ForbiddenResponse,
  http409ConflictResponse,
  http500ServerErrorResponse,
  http504GatewayTimeoutResponse,
  getHeader,
  serializeResponseHeaders,
} from "../../lib/httpResponseHelper.js";
import { validateEnv } from "../../lib/env.js";
import { processSqsRecords } from "../../lib/sqsWorkerHelper.js";
import { recordFiledReceipt, receiptPeriodOf } from "../../services/filedReceipt.js";
import { closeVatReturnRow } from "../../data/dynamoDbDueListRepository.js";
import {
  getAsyncRequest,
  claimSubmissionLock,
  releaseSubmissionLock,
  takeOverSubmissionLock,
  vatSubmissionLockId,
} from "../../data/dynamoDbAsyncRequestRepository.js";
import { registerLambdaRoute } from "../../lib/httpServerToLambdaAdaptor.js";
import { enforceBundles } from "../../services/bundleManagement.js";
import {
  UnauthorizedTokenError,
  validateHmrcAccessToken,
  http403ForbiddenFromBundleEnforcement,
  http403VrnNotHeldFromHmrcResponse,
  generateHmrcErrorResponseWithRetryAdvice,
  hmrcHttpPost,
  HmrcTimeoutError,
  validateFraudPreventionHeaders,
  buildHmrcHeaders,
} from "../../services/hmrcApi.js";
import { isValidVrn, isValidIsoDate, extractHmrcErrorCode } from "../../lib/hmrcValidation.js";
import {
  findObligationByDateRange,
  obligationLookupScenario,
  obligationLookupWindow,
  describeObligationPeriod,
  syntheticPeriodKeys,
} from "../../lib/obligationFormatter.js";
import { getVatObligations } from "./hmrcVatObligationGet.js";
import {
  detectRequestFormat,
  buildVatReturnBody,
  buildVatReturnBodyFromLegacy,
  isValidMonetaryAmount,
  isValidWholeAmount,
} from "../../lib/vatReturnTypes.js";
import * as asyncApiServices from "../../services/asyncApiServices.js";
import { buildFraudHeaders, detectVendorPublicIp } from "../../lib/buildFraudHeaders.js";
import { initializeSalt } from "../../services/subHasher.js";
import { publishActivityEvent, publishActivityFailureEvent, resolveActorClass } from "../../lib/activityAlert.js";
import { validatedVatFillSource } from "../../services/vatFillSource.js";
import { warmOperators } from "../../lib/operators.js";
import { emitMetric } from "../../lib/emfMetrics.js";
import { isClientAuthorisedForService } from "../../lib/hmrcAgentAuthorisation.js";

const logger = createLogger({ source: "app/functions/hmrc/hmrcVatReturnPost.js" });

// The Agent Authorisation API's service identifier for VAT.
const AGENT_AUTHORISATION_SERVICE = "MTD-VAT";

const MAX_WAIT_MS = 25000;
const HMRC_TIMEOUT_MESSAGE = "HMRC did not answer in time. Your return was not confirmed. Check your HMRC account, then try again.";
const DEFAULT_WAIT_MS = 0;

const BUSINESS_METRICS_NAMESPACE = "Submit/Business";

function emitSubmissionMetric(metricName, actor) {
  emitMetric({ namespace: BUSINESS_METRICS_NAMESPACE, metricName, dimensions: { Actor: actor } });
}

/**
 * Determine whether an HMRC failure warrants a failure metric.
 *
 * A failure metric is emitted for errors on our side or HMRC's side, not for
 * customer validation errors (like picking the wrong dates).
 *
 * @param {number} status - HTTP status code from HMRC
 * @returns {boolean} true if a failure metric should be emitted
 */
function shouldEmitFailureMetric(status) {
  // 400: customer validation error (e.g., dates don't match any obligation)
  // 401/403: our token handling issue
  // 429: our rate limiting
  // 5xx: HMRC server error
  return status !== 400;
}

/**
 * Record a failed VAT filing attempt: one business metric and one activity event.
 *
 * A failed filing is a customer-facing incident. The metric is emitted only for
 * real errors (ours or HMRC's), not for customer validation failures. The activity
 * event fires for all failures to track the funnel.
 *
 * @param {Object} params
 * @param {string} params.failure - Failure category
 * @param {string} params.summary - Human-readable summary for alerting
 * @param {string} [params.userSub]
 * @param {Object} [params.detail] - Additional non-identifying detail fields
 * @param {boolean} [params.emitMetric=true] - Whether to emit the failure metric
 * @param {string} [params.clientId] - carried onto the event detail when this is a client-scoped submission
 */
async function recordSubmissionFailure({ failure, summary, userSub, detail = {}, emitMetric = true, clientId }) {
  await warmOperators();
  const actor = resolveActorClass();
  if (emitMetric) {
    emitSubmissionMetric("VatSubmissionFailure", actor);
  }
  await publishActivityFailureEvent({
    event: "vat-return-failed",
    summary,
    failure,
    userSub,
    actor,
    clientId,
    detail,
  });
}

// Server hook for Express app, and construction of a Lambda-like event from HTTP request)
/* v8 ignore start */
export function apiEndpoint(app) {
  registerLambdaRoute(app, "post", "/api/v1/hmrc/vat/return", ingestHandler);
  app.head("/api/v1/hmrc/vat/return", async (httpRequest, httpResponse) => {
    httpResponse.status(200).send();
  });
}
/* v8 ignore stop */

// The longest a filing waits for its due list row to close.
export const DUE_LIST_ROW_CLOSE_LIMIT_MS = 3000;

/**
 * Closes the account's due list row for the period a filed return covers. The filing is done by
 * then, so a failure here is logged, with no personal data, and changes neither the filing's answer
 * nor its receipt; a close that has not answered within DUE_LIST_ROW_CLOSE_LIMIT_MS is left behind
 * the same way. A practice's filing for a client leaves the practice's own list as it is.
 * @param {string} userSub
 * @param {string|undefined} periodEnd
 * @param {string|undefined} clientId
 */
export async function closeDueListVatRow(userSub, periodEnd, clientId) {
  if (clientId || !periodEnd || !process.env.DUE_LIST_DYNAMODB_TABLE_NAME) return;
  let limit;
  try {
    const overLimit = new Promise((resolve, reject) => {
      limit = setTimeout(
        () => reject(Object.assign(new Error("the row close did not answer in time"), { name: "TimeoutError" })),
        DUE_LIST_ROW_CLOSE_LIMIT_MS,
      );
    });
    const { matched, closed } = await Promise.race([closeVatReturnRow(userSub, periodEnd), overLimit]);
    logger.info({ message: "Due list VAT return row after filing", matched, closed });
  } catch (error) {
    logger.warn({ message: "The due list VAT return row could not be closed after filing", errorName: error.name });
  } finally {
    clearTimeout(limit);
  }
}

// eslint-disable-next-line sonarjs/cognitive-complexity
export function extractAndValidateParameters(event, errorMessages) {
  const parsedBody = parseRequestBody(event);
  const {
    vatNumber,
    // A practice acting for a client resolves the VRN from the client row instead of
    // vatNumber above.
    clientId,
    // Period dates for server-side resolution via obligations API
    periodStart,
    periodEnd,
    runFraudPreventionHeaderValidation,
    // Synthetic-only option: allow using any available open obligation if dates don't match
    allowSyntheticObligations,
    // Legacy single-field format
    vatDue,
    // New 9-box format fields
    vatDueSales,
    vatDueAcquisitions,
    vatReclaimedCurrPeriod,
    totalValueSalesExVAT,
    totalValuePurchasesExVAT,
    totalValueGoodsSuppliedExVAT,
    totalAcquisitionsExVAT,
    // Optional: declaration confirmation (required for new format in Phase 4)
    declarationConfirmed,
    // The reader's language choice ("cy" or "en"); the receipt email follows it
    language,
    // How the form's boxes were filled: a file, a hand-off or typing
    fillSource,
  } = parsedBody || {};

  // Detect request format (9-box or legacy)
  const requestFormat = detectRequestFormat(parsedBody);

  // Collect validation errors for required fields. A client-scoped request resolves its VRN
  // from the client row instead, so vatNumber is not required from the body when clientId is set.
  if (!vatNumber && !clientId) errorMessages.push("Missing vatNumber parameter from body");

  // periodStart and periodEnd are required - periodKey is resolved from obligations
  if (!periodStart) errorMessages.push("Missing periodStart parameter from body");
  if (!periodEnd) errorMessages.push("Missing periodEnd parameter from body");

  // Validate date formats - log rejected values for debugging
  if (periodStart && !isValidIsoDate(periodStart)) {
    logger.warn({ message: "Rejected periodStart - invalid date format", rejectedValue: periodStart });
    errorMessages.push(`Invalid periodStart format '${periodStart}' - must be YYYY-MM-DD`);
  }
  if (periodEnd && !isValidIsoDate(periodEnd)) {
    logger.warn({ message: "Rejected periodEnd - invalid date format", rejectedValue: periodEnd });
    errorMessages.push(`Invalid periodEnd format '${periodEnd}' - must be YYYY-MM-DD`);
  }

  // Format-specific validation
  let vatReturnData = null;
  if (requestFormat === "nine-box") {
    // New 9-box format validation
    if (vatDueSales === undefined) errorMessages.push("Missing vatDueSales (Box 1)");
    if (vatDueAcquisitions === undefined) errorMessages.push("Missing vatDueAcquisitions (Box 2)");
    if (vatReclaimedCurrPeriod === undefined) errorMessages.push("Missing vatReclaimedCurrPeriod (Box 4)");
    if (totalValueSalesExVAT === undefined) errorMessages.push("Missing totalValueSalesExVAT (Box 6)");
    if (totalValuePurchasesExVAT === undefined) errorMessages.push("Missing totalValuePurchasesExVAT (Box 7)");
    if (totalValueGoodsSuppliedExVAT === undefined) errorMessages.push("Missing totalValueGoodsSuppliedExVAT (Box 8)");
    if (totalAcquisitionsExVAT === undefined) errorMessages.push("Missing totalAcquisitionsExVAT (Box 9)");

    // Validate decimal fields (Boxes 1, 2, 4) - log rejected values for debugging
    if (vatDueSales !== undefined && !isValidMonetaryAmount(Number(vatDueSales))) {
      logger.warn({ message: "Rejected vatDueSales (Box 1) - invalid monetary format", rejectedValue: vatDueSales });
      errorMessages.push("Invalid vatDueSales (Box 1) - must be a valid monetary amount with max 2 decimal places");
    }
    if (vatDueAcquisitions !== undefined && !isValidMonetaryAmount(Number(vatDueAcquisitions))) {
      logger.warn({ message: "Rejected vatDueAcquisitions (Box 2) - invalid monetary format", rejectedValue: vatDueAcquisitions });
      errorMessages.push("Invalid vatDueAcquisitions (Box 2) - must be a valid monetary amount with max 2 decimal places");
    }
    if (vatReclaimedCurrPeriod !== undefined && !isValidMonetaryAmount(Number(vatReclaimedCurrPeriod))) {
      logger.warn({ message: "Rejected vatReclaimedCurrPeriod (Box 4) - invalid monetary format", rejectedValue: vatReclaimedCurrPeriod });
      errorMessages.push("Invalid vatReclaimedCurrPeriod (Box 4) - must be a valid monetary amount with max 2 decimal places");
    }

    // Validate integer fields (Boxes 6-9) - log rejected values for debugging
    if (totalValueSalesExVAT !== undefined && !isValidWholeAmount(Math.round(Number(totalValueSalesExVAT)))) {
      logger.warn({ message: "Rejected totalValueSalesExVAT (Box 6) - must be whole number", rejectedValue: totalValueSalesExVAT });
      errorMessages.push("Invalid totalValueSalesExVAT (Box 6) - must be a whole number");
    }
    if (totalValuePurchasesExVAT !== undefined && !isValidWholeAmount(Math.round(Number(totalValuePurchasesExVAT)))) {
      logger.warn({ message: "Rejected totalValuePurchasesExVAT (Box 7) - must be whole number", rejectedValue: totalValuePurchasesExVAT });
      errorMessages.push("Invalid totalValuePurchasesExVAT (Box 7) - must be a whole number");
    }
    if (totalValueGoodsSuppliedExVAT !== undefined && !isValidWholeAmount(Math.round(Number(totalValueGoodsSuppliedExVAT)))) {
      logger.warn({
        message: "Rejected totalValueGoodsSuppliedExVAT (Box 8) - must be whole number",
        rejectedValue: totalValueGoodsSuppliedExVAT,
      });
      errorMessages.push("Invalid totalValueGoodsSuppliedExVAT (Box 8) - must be a whole number");
    }
    if (totalAcquisitionsExVAT !== undefined && !isValidWholeAmount(Math.round(Number(totalAcquisitionsExVAT)))) {
      logger.warn({ message: "Rejected totalAcquisitionsExVAT (Box 9) - must be whole number", rejectedValue: totalAcquisitionsExVAT });
      errorMessages.push("Invalid totalAcquisitionsExVAT (Box 9) - must be a whole number");
    }

    // Build VAT return data if no errors
    if (errorMessages.length === 0) {
      vatReturnData = buildVatReturnBody({
        periodKey: null, // Will be resolved from obligations
        vatDueSales: Number(vatDueSales),
        vatDueAcquisitions: Number(vatDueAcquisitions),
        vatReclaimedCurrPeriod: Number(vatReclaimedCurrPeriod),
        totalValueSalesExVAT: Number(totalValueSalesExVAT),
        totalValuePurchasesExVAT: Number(totalValuePurchasesExVAT),
        totalValueGoodsSuppliedExVAT: Number(totalValueGoodsSuppliedExVAT),
        totalAcquisitionsExVAT: Number(totalAcquisitionsExVAT),
      });
    }
  } else {
    // Legacy single-field format validation
    if (vatDue !== 0 && !vatDue) errorMessages.push("Missing vatDue parameter from body");

    const numVatDue = typeof vatDue === "number" ? vatDue : Number(vatDue);
    if (vatDue !== undefined && vatDue !== null && Number.isNaN(numVatDue)) {
      errorMessages.push("Invalid vatDue - must be a number");
    }

    // Build VAT return data from legacy format
    if (errorMessages.length === 0) {
      vatReturnData = buildVatReturnBodyFromLegacy({ periodKey: null, vatDue: numVatDue });
    }
  }

  if (vatNumber && !isValidVrn(vatNumber)) {
    // Log VRN validation failure - VRN itself is logged as it's not PII (it's a public business identifier)
    logger.warn({ message: "Rejected vatNumber - invalid VRN format", rejectedVrnLength: vatNumber?.length });
    errorMessages.push("Invalid vatNumber format - must be 9 digits");
  }

  // Extract HMRC account (synthetic/live) from header hmrcAccount
  const hmrcAccountHeader = getHeader(event.headers, "hmrcAccount") || "";
  const hmrcAccount = hmrcAccountHeader.toLowerCase();
  if (hmrcAccount && hmrcAccount !== "synthetic" && hmrcAccount !== "live") {
    errorMessages.push("Invalid hmrcAccount header. Must be either 'synthetic' or 'live' if provided.");
  }

  const runFraudPreventionHeaderValidationBool =
    runFraudPreventionHeaderValidation === true || runFraudPreventionHeaderValidation === "true";

  // In synthetic mode, use any available open obligation only when the caller opts in. An absent
  // or falsy value keeps strict obligation matching, since HMRC's sandbox can return an
  // already-fulfilled period.
  const allowSyntheticObligationsBool =
    hmrcAccount === "synthetic" && (allowSyntheticObligations === true || allowSyntheticObligations === "true");

  return {
    vatNumber,
    clientId,
    periodStart,
    periodEnd,
    vatReturnData,
    requestFormat,
    hmrcAccount,
    runFraudPreventionHeaderValidation: runFraudPreventionHeaderValidationBool,
    allowSyntheticObligations: allowSyntheticObligationsBool,
    declarationConfirmed,
    language: language === "cy" ? "cy" : "en",
    fillSource: validatedVatFillSource(fillSource, errorMessages),
  };
}

/**
 * Resolve the opaque HMRC period key for the period the customer entered.
 *
 * Returns `{ periodKey }` when a period can be filed, or `{ response }` carrying the HTTP
 * response to send back — the period is already filed, matches nothing HMRC knows about, or
 * the obligations call failed.
 */
async function resolvePeriodKeyFromObligations({
  request,
  responseHeaders,
  vatNumber,
  periodStart,
  periodEnd,
  hmrcAccessToken,
  govClientHeaders,
  govTestScenarioHeader,
  hmrcAccount,
  allowSyntheticObligations,
  userSub,
  runFraudPreventionHeaderValidation,
  requestId,
  traceparent,
  correlationId,
  clientId,
}) {
  logger.info({ message: "Resolving periodKey from date range", periodStart, periodEnd, vatNumber });

  const { obligationsScenario, lookupHeaders } = obligationLookupScenario(govClientHeaders, govTestScenarioHeader);
  const { obligations, hmrcResponse } = await getVatObligations(
    vatNumber,
    hmrcAccessToken,
    lookupHeaders,
    obligationsScenario,
    hmrcAccount,
    // No status filter: a period already filed comes back as fulfilled, and telling the
    // customer that is far more use than reporting no open obligation.
    obligationLookupWindow(periodStart, periodEnd),
    userSub,
    runFraudPreventionHeaderValidation,
    requestId,
    traceparent,
    correlationId,
    clientId,
  );

  if (!hmrcResponse.ok) {
    logger.error({ message: "Failed to fetch obligations for period resolution", status: hmrcResponse.status });
    const hmrcCode = extractHmrcErrorCode(hmrcResponse.data);
    await recordSubmissionFailure({
      failure: "obligation-lookup-failed",
      summary: "VAT return blocked: could not read obligations from HMRC",
      userSub,
      detail: { hmrcStatus: hmrcResponse.status, ...(hmrcCode ? { hmrcCode } : {}) },
      clientId,
    });
    const vrnNotHeld = http403VrnNotHeldFromHmrcResponse(hmrcAccessToken, hmrcResponse, responseHeaders, vatNumber);
    if (vrnNotHeld) return { response: vrnNotHeld };
    return {
      response: buildValidationError(request, [`Failed to resolve period key: HMRC returned ${hmrcResponse.status}`], responseHeaders),
    };
  }

  // obligations is the full HMRC response body containing { obligations: [...] }
  const obligationsArray = obligations?.obligations || [];
  const matchedObligation = findObligationByDateRange(obligationsArray, periodStart, periodEnd);

  if (matchedObligation?.status === "O") {
    return { periodKey: matchedObligation.periodKey };
  }
  if (allowSyntheticObligations) {
    // HMRC's sandbox hands out obligations that have nothing to do with the dates a tester
    // types, so the return is filed under a key derived from whatever open obligation is on
    // offer. The lookup path derives the same keys from the same obligations, so a return
    // filed here can be read back. Never reached against the live HMRC account.
    const [periodKey] = syntheticPeriodKeys(obligationsArray, periodStart);
    logger.info({
      message: "allowSyntheticObligations: filing under a period key derived from the sandbox's obligations",
      requestedPeriod: { periodStart },
      periodKey,
    });
    return { periodKey };
  }

  if (matchedObligation?.status === "F") {
    const period = describeObligationPeriod(matchedObligation);
    logger.warn({
      message: "Requested period has already been filed at HMRC",
      periodStart,
      periodEnd,
      received: matchedObligation.received,
    });
    await recordSubmissionFailure({
      failure: "obligation-already-fulfilled",
      summary: "VAT return blocked: period already filed at HMRC",
      userSub,
      detail: { received: matchedObligation.received },
      emitMetric: false,
      clientId,
    });
    const receivedOn = matchedObligation.received
      ? ` HMRC received it on ${new Date(matchedObligation.received).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}.`
      : "";
    return {
      response: http409ConflictResponse({
        request,
        headers: { ...responseHeaders },
        message: `The VAT period ${period} has already been submitted to HMRC.`,
        error: {
          reason: "obligation_already_fulfilled",
          userMessage: `The VAT period ${period} has already been submitted to HMRC, so it cannot be submitted again.${receivedOn}`,
          actionAdvice: "Your receipt is on the receipts page. To change a submitted return, contact HMRC.",
          periodStart,
          periodEnd,
          received: matchedObligation.received,
        },
      }),
    };
  }

  const openPeriods = obligationsArray.filter((o) => o.status === "O").map(describeObligationPeriod);
  logger.warn({ message: "No matching obligation found for date range", periodStart, periodEnd, obligations: obligationsArray });
  await recordSubmissionFailure({
    failure: "obligation-not-matched",
    summary: "VAT return blocked: no open obligation for the requested period",
    userSub,
    emitMetric: false,
    clientId,
  });
  const openPeriodsAdvice = openPeriods.length
    ? ` HMRC is expecting a return for: ${openPeriods.join("; ")}.`
    : " HMRC is not expecting a return for any period near those dates.";
  return {
    response: buildValidationError(
      request,
      [`No open VAT obligation found for period ${periodStart} to ${periodEnd}.${openPeriodsAdvice}`],
      responseHeaders,
    ),
  };
}

// One filing per VAT number and period at a time: a second request, from a second press or a
// second tab, is refused with 409 before it reaches HMRC, so HMRC never sees the twin. Answers
// the refusal, or null when this request now holds the lock or is a poll of a request already
// under way.
async function refuseWhileFilingInProgress({
  persistedRequest,
  userSub,
  vatNumber,
  periodKey,
  requestId,
  tableName,
  request,
  responseHeaders,
}) {
  if (persistedRequest) return null;
  const lockId = vatSubmissionLockId(vatNumber, periodKey);
  const lock = await claimSubmissionLock(userSub, lockId, requestId, tableName);
  if (lock.claimed) return null;
  // A holder whose request failed before HMRC answered it (its message never reached the queue)
  // gives no answer that would release the lock, so the next request takes it over.
  if (lock.heldBy) {
    const holder = await getAsyncRequest(userSub, lock.heldBy, tableName);
    if (holder?.status === "failed" && (await takeOverSubmissionLock(userSub, lockId, lock.heldBy, requestId, tableName))) return null;
  }
  return http409ConflictResponse({
    request,
    headers: { ...responseHeaders },
    message: "This VAT return is already being sent to HMRC.",
    error: {
      reason: "submission_in_progress",
      requestId: lock.heldBy,
      userMessage: "This VAT return is already being sent to HMRC. Nothing more has been sent.",
      actionAdvice: "Wait for the receipt of the return already on its way. It will be on the receipts page.",
    },
  });
}

// A processor that gives the filing's lock back once its answer is final, unless HMRC filed the
// return: a filed period keeps its lock for the hold, so a later request for it is refused here
// before HMRC refuses it as a duplicate.
function releasingSubmissionLock(tableName, processPayload) {
  return async (payload) => {
    let result;
    try {
      result = await processPayload(payload);
      return result;
    } finally {
      if (!result?.hmrcResponse?.ok) {
        await releaseSubmissionLock(
          payload.userSub,
          vatSubmissionLockId(payload.vatNumber, payload.periodKey),
          payload.requestId,
          tableName,
        );
      }
    }
  };
}

// The send of one VAT return to HMRC and, when HMRC files it, its receipt and the due list row it
// closes. The processor of a request handled within its own invocation.
async function submitAndRecordVatReturn(payload) {
  const { receipt, hmrcResponse, hmrcResponseBody } = await submitVat(
    payload.periodKey,
    payload.vatReturnData,
    payload.vatNumber,
    payload.hmrcAccount,
    payload.hmrcAccessToken,
    payload.govClientHeaders,
    payload.userSub,
    payload.govTestScenarioHeader,
    payload.runFraudPreventionHeaderValidation,
    payload.requestId,
    payload.traceparent,
    payload.correlationId,
    payload.clientId,
    payload.fillSource,
  );

  const serializableHmrcResponse = {
    ok: hmrcResponse.ok,
    status: hmrcResponse.status,
    statusText: hmrcResponse.statusText,
    headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
  };

  const resultData = {
    receipt,
    hmrcResponse: serializableHmrcResponse,
    hmrcResponseBody,
    periodKey: payload.periodKey, // Include resolved periodKey in response
  };

  if (!hmrcResponse.ok) {
    return resultData;
  }

  const formBundleNumber = receipt?.formBundleNumber ?? receipt?.formBundle;
  let receiptId;
  if (payload.userSub && formBundleNumber) {
    const timestamp = new Date().toISOString();
    receiptId = `${timestamp}-${formBundleNumber}`;
    await recordFiledReceipt({
      userSub: payload.userSub,
      receiptId,
      receipt: { ...receipt, vrn: payload.vatNumber, fillSource: payload.fillSource },
      actor: resolveActorClass(),
      clientId: payload.clientId,
      receiptKind: "vat-return",
      receiptPeriod: receiptPeriodOf(payload.periodStart, payload.periodEnd),
      synthetic: payload.hmrcAccount === "synthetic",
      language: payload.language,
    });
    resultData.receiptId = receiptId;
    await closeDueListVatRow(payload.userSub, payload.periodEnd, payload.clientId);
  }

  return resultData;
}

// Token enforcement: a caller with no tokens for VAT submission (the "value action") is
// blocked before HMRC is ever called — initial request only. The token itself is charged
// only once HMRC confirms success (see submitVat), so a submission HMRC rejects costs nothing.
// Answers the refusal, or null when the request may go on.
async function refuseWhenOutOfTokens({ isInitialRequest, userSub, clientId, request, responseHeaders }) {
  if (!isInitialRequest) return null;
  const activityId = "submit-vat";
  try {
    const { hasTokensForActivity } = await import("../../services/tokenEnforcement.js");
    const { loadCatalogFromRoot } = await import("../../services/productCatalog.js");
    const catalog = loadCatalogFromRoot();
    const tokenCheck = await hasTokensForActivity(userSub, activityId, catalog);
    if (!tokenCheck.available) {
      logger.info({ message: "Token enforcement blocked submission", activityId, reason: tokenCheck.reason });
      await recordSubmissionFailure({
        failure: "tokens-exhausted",
        summary: "VAT return blocked: submission allowance used up",
        userSub,
        clientId,
      });
      return http403ForbiddenResponse({
        request,
        headers: responseHeaders,
        message: "Token limit reached",
        error: { reason: "tokens_exhausted", tokensRemaining: 0 },
      });
    }
  } catch (error) {
    logger.error({ message: "Token enforcement error", error: error.message, stack: error.stack });
    await recordSubmissionFailure({
      failure: "internal-error",
      summary: "VAT return failed while checking the submission allowance",
      userSub,
      clientId,
    });
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: "Token enforcement failed",
    });
  }
  return null;
}

// HTTP request/response, aware Lambda ingestHandler function
export async function ingestHandler(event) {
  await initializeSalt();
  await detectVendorPublicIp();
  validateEnv([
    "HMRC_BASE_URI",
    "RECEIPTS_DYNAMODB_TABLE_NAME",
    "BUNDLE_DYNAMODB_TABLE_NAME",
    "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
    "HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME",
    "SQS_QUEUE_URL",
  ]);

  // trace: 1
  const { request, requestId, traceparent, correlationId } = extractRequest(event);

  const asyncRequestsTableName = process.env.HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME;
  const sqsQueueUrl = process.env.SQS_QUEUE_URL;

  let errorMessages = [];

  // A practice acting for a client names the client instead of a VRN; read early so it can be
  // passed into bundle enforcement's own practice check.
  const clientId = parseRequestBody(event)?.clientId || undefined;

  // Bundle enforcement
  let userSub;
  let bundleIds;
  let client;
  try {
    ({ userSub, bundleIds, client } = await enforceBundles(event, { clientId }));
  } catch (error) {
    // Note: Tracing headers (x-request-id, traceparent) are available via context
    // but not currently included in 403 error responses. The request URL is passed
    // for logging purposes. See httpResponseHelper.js for response header handling.
    // Our own entitlement check refused it before any call to HMRC, so it is no failed filing.
    await recordSubmissionFailure({ failure: "access-denied", summary: "VAT return blocked: no entitlement", emitMetric: false, clientId });
    return http403ForbiddenFromBundleEnforcement(error, request);
  }

  // If HEAD request, return 200 OK immediately after bundle enforcement
  if (event?.requestContext?.http?.method === "HEAD") {
    return http200OkResponse({
      request,
      headers: { "Content-Type": "application/json" },
      data: {},
    });
  }

  if (clientId && !isClientAuthorisedForService(client, AGENT_AUTHORISATION_SERVICE)) {
    logger.warn({ message: "Client-scoped request refused: not authorised for MTD-VAT", clientId });
    await recordSubmissionFailure({
      failure: "client-not-authorised",
      summary: "VAT return blocked: client not authorised for MTD-VAT",
      userSub,
      clientId,
    });
    return http403ForbiddenResponse({
      request,
      headers: { "Content-Type": "application/json" },
      message: "Client is not authorised for MTD-VAT",
      error: { code: "client-not-authorised" },
    });
  }

  // Extract and validate parameters
  const {
    vatNumber,
    periodStart,
    periodEnd,
    vatReturnData,
    requestFormat,
    hmrcAccount,
    runFraudPreventionHeaderValidation,
    allowSyntheticObligations,
    language,
    fillSource,
  } = extractAndValidateParameters(event, errorMessages);
  // A request names its HMRC grant in the x-mcp-hmrc-grant header, or as a grant id bearer.
  const hmrcAccessToken = await grantAccessTokenFromEvent(event);

  // A client-scoped request resolves its VRN from the client row, never from the request body.
  const resolvedVatNumber = clientId ? client.identifiers?.vrn : vatNumber;

  // Generate Gov-Client headers and collect any header-related validation errors
  const { govClientHeaders, govClientErrorMessages } = buildFraudHeaders(event, { bundleIds });
  const govTestScenarioHeader = getHeader(govClientHeaders, "Gov-Test-Scenario");
  errorMessages = errorMessages.concat(govClientErrorMessages || []);

  // periodKey will be resolved from obligations
  let normalizedPeriodKey = null;

  const responseHeaders = { ...govClientHeaders };

  // Non-authorization validation errors (collect field/header issues first)
  if (errorMessages.length > 0) {
    if (!hmrcAccessToken) errorMessages.push("Missing Authorization Bearer token");
    return buildValidationError(request, errorMessages, responseHeaders);
  }

  // Validate token format only after other validation passes
  try {
    validateHmrcAccessToken(hmrcAccessToken);
  } catch (err) {
    await recordSubmissionFailure({
      failure: "auth-expired",
      summary: "VAT return rejected: HMRC authorisation invalid",
      userSub,
      clientId,
    });
    // If token is explicitly unauthorized, return 401; otherwise return 400 with validation message only
    if (err instanceof UnauthorizedTokenError) {
      return http401UnauthorizedResponse({
        request,
        headers: { ...responseHeaders },
        message: err.message,
        error: {},
      });
    }
    return buildValidationError(request, [err.toString()], responseHeaders);
  }

  logger.info({ "Checking for test scenario": govTestScenarioHeader });
  if (govTestScenarioHeader === "SUBMIT_API_HTTP_500") {
    return http500ServerErrorResponse({
      request,
      headers: { ...responseHeaders },
      message: `Simulated server error for testing scenario: ${govTestScenarioHeader}`,
    });
  }

  // Detect poll vs initial request, and look up any persisted async record before doing
  // any work that depends on live HMRC state (periodKey resolution, token consumption).
  // After a successful submission HMRC flips the obligation status O→F, so re-resolving
  // the periodKey on a poll would 404 and surface a spurious error to the customer.
  const isInitialRequest = getHeader(event.headers, "x-initial-request") === "true";
  let persistedRequest = null;
  if (!isInitialRequest) {
    persistedRequest = await getAsyncRequest(userSub, requestId, asyncRequestsTableName);
  }

  if (!persistedRequest) {
    try {
      const resolution = await resolvePeriodKeyFromObligations({
        request,
        responseHeaders,
        vatNumber: resolvedVatNumber,
        periodStart,
        periodEnd,
        hmrcAccessToken,
        govClientHeaders,
        govTestScenarioHeader,
        hmrcAccount,
        allowSyntheticObligations,
        userSub,
        runFraudPreventionHeaderValidation,
        requestId,
        traceparent,
        correlationId,
        clientId,
      });
      if (resolution.response) {
        return resolution.response;
      }
      normalizedPeriodKey = resolution.periodKey.toUpperCase();
      logger.info({ message: "Resolved periodKey from date range", periodStart, periodEnd, resolvedPeriodKey: normalizedPeriodKey });
    } catch (error) {
      logger.error({ message: "Error resolving periodKey from obligations", error: error.message });
      if (error instanceof HmrcTimeoutError) {
        await recordSubmissionFailure({
          failure: "hmrc-timeout",
          summary: "VAT return blocked: HMRC did not answer the obligation lookup in time",
          userSub,
          clientId,
        });
        return http504GatewayTimeoutResponse({ request, headers: { ...responseHeaders }, message: HMRC_TIMEOUT_MESSAGE });
      }
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "VAT return failed while resolving the obligation period",
        userSub,
        clientId,
      });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: `Failed to resolve period key: ${error.message}`,
      });
    }
  }

  const outOfTokens = await refuseWhenOutOfTokens({ isInitialRequest, userSub, clientId, request, responseHeaders });
  if (outOfTokens) return outOfTokens;

  const waitTimeMs = parseInt(getHeader(event.headers, "x-wait-time-ms") || DEFAULT_WAIT_MS, 10);

  // enforceBundles (above) already put the signed-in user's email into context, via
  // extractUserFromAuthorizerContext. Carry it in the SQS payload too: the worker Lambda
  // that actually publishes vat-return-submitted runs in a separate invocation with its
  // own empty context, so resolveActorClass() there would otherwise see no email and fall
  // back to the requestId prefix, which a probe calling this endpoint directly never sets.
  const userEmail = context.get("userEmail") || null;

  // trace: 2
  const payload = {
    vatNumber: resolvedVatNumber,
    clientId,
    periodKey: normalizedPeriodKey,
    vatReturnData,
    requestFormat,
    hmrcAccount,
    hmrcAccessToken,
    govClientHeaders,
    userSub,
    userEmail,
    govTestScenarioHeader,
    runFraudPreventionHeaderValidation,
    language,
    fillSource,
    requestId,
    traceparent,
    correlationId,
    periodStart,
    periodEnd,
  };
  logger.info({ message: "Handler entry", waitTimeMs, requestId, isInitialRequest });

  const refusal = await refuseWhileFilingInProgress({
    persistedRequest,
    userSub,
    vatNumber: resolvedVatNumber,
    periodKey: normalizedPeriodKey,
    requestId,
    tableName: asyncRequestsTableName,
    request,
    responseHeaders,
  });
  if (refusal) return refusal;

  let result = null;
  try {
    if (persistedRequest) {
      logger.info({ message: "Found persisted request", requestId, status: persistedRequest.status });
      if (persistedRequest.status === "completed") {
        result = persistedRequest.data;
      } else if (persistedRequest.status === "failed") {
        throw new asyncApiServices.RequestFailedError(persistedRequest.data);
      }
      // If processing, result stays null and we skip initiation
    } else {
      logger.info({ message: "Initiating new processing", requestId });
      // trace: 3
      const processor = releasingSubmissionLock(asyncRequestsTableName, submitAndRecordVatReturn);

      // trace: 4
      result = await asyncApiServices.initiateProcessing({
        processor,
        userId: userSub,
        requestId,
        traceparent,
        correlationId,
        waitTimeMs,
        payload,
        tableName: asyncRequestsTableName,
        queueUrl: sqsQueueUrl,
        maxWaitMs: MAX_WAIT_MS,
      });
    }
  } catch (error) {
    if (error instanceof asyncApiServices.RequestFailedError) {
      result = error.data;
    } else {
      logger.error({ message: "Unexpected error during VAT submission", error: error.message, stack: error.stack });
      if (error instanceof HmrcTimeoutError) {
        await recordSubmissionFailure({
          failure: "hmrc-timeout",
          summary: "VAT return not confirmed: HMRC did not answer in time",
          userSub,
          clientId,
        });
        return http504GatewayTimeoutResponse({ request, headers: { ...responseHeaders }, message: HMRC_TIMEOUT_MESSAGE });
      }
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "VAT return failed unexpectedly",
        userSub,
        clientId,
      });
      return http500ServerErrorResponse({
        request,
        headers: { ...responseHeaders },
        message: "Internal server error",
        error: error.message,
      });
    }
  }

  if (result && result.hmrcResponse && !result.hmrcResponse.ok) {
    return generateHmrcErrorResponseWithRetryAdvice(
      request,
      result.hmrcResponse,
      result.hmrcResponseBody,
      hmrcAccessToken,
      responseHeaders,
      { vrn: resolvedVatNumber },
    );
  }

  return asyncApiServices.respond({
    request,
    requestId,
    responseHeaders,
    data: result,
  });
}

// SQS worker Lambda ingestHandler function
export async function workerHandler(event) {
  const asyncRequestsTableName = process.env.HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME;

  return processSqsRecords(event, {
    requiredEnv: [
      "HMRC_BASE_URI",
      "RECEIPTS_DYNAMODB_TABLE_NAME",
      "BUNDLE_DYNAMODB_TABLE_NAME",
      "HMRC_API_REQUESTS_DYNAMODB_TABLE_NAME",
      "HMRC_VAT_RETURN_POST_ASYNC_REQUESTS_TABLE_NAME",
    ],
    logger,
    errorPolicy: "classify",
    processRecord: async (payload, { userId: userSub, requestId }) => {
      const { receipt, hmrcResponse, hmrcResponseBody } = await submitVat(
        payload.periodKey,
        payload.vatReturnData,
        payload.vatNumber,
        payload.hmrcAccount,
        payload.hmrcAccessToken,
        payload.govClientHeaders,
        payload.userSub,
        payload.govTestScenarioHeader,
        payload.runFraudPreventionHeaderValidation,
        payload.requestId,
        payload.traceparent,
        payload.correlationId,
        payload.clientId,
        payload.fillSource,
      );

      const serializableHmrcResponse = {
        ok: hmrcResponse.ok,
        status: hmrcResponse.status,
        statusText: hmrcResponse.statusText,
        headers: Object.fromEntries(serializeResponseHeaders(hmrcResponse.headers)),
      };

      const result = {
        receipt,
        hmrcResponse: serializableHmrcResponse,
        hmrcResponseBody,
        periodKey: payload.periodKey, // Include resolved periodKey in response
      };

      if (!hmrcResponse.ok) {
        // Distinguish retryable errors (e.g. 429, 503, 504)
        const isRetryable = [429, 503, 504].includes(hmrcResponse.status);
        if (isRetryable) {
          throw new Error(`HMRC temporary error ${hmrcResponse.status}: ${JSON.stringify(hmrcResponseBody)}`);
        }

        await asyncApiServices.complete({
          asyncRequestsTableName,
          requestId,
          userSub,
          result,
        });
        await releaseSubmissionLock(userSub, vatSubmissionLockId(payload.vatNumber, payload.periodKey), requestId, asyncRequestsTableName);
        return;
      }

      const formBundleNumber = receipt?.formBundleNumber ?? receipt?.formBundle;
      let receiptId;
      if (userSub && formBundleNumber) {
        const timestamp = new Date().toISOString();
        receiptId = `${timestamp}-${formBundleNumber}`;
        await recordFiledReceipt({
          userSub,
          receiptId,
          receipt: { ...receipt, vrn: payload.vatNumber, fillSource: payload.fillSource },
          actor: resolveActorClass(),
          clientId: payload.clientId,
          receiptKind: "vat-return",
          receiptPeriod: receiptPeriodOf(payload.periodStart, payload.periodEnd),
          synthetic: payload.hmrcAccount === "synthetic",
          language: payload.language,
        });
        result.receiptId = receiptId;
      }

      await asyncApiServices.complete({
        asyncRequestsTableName,
        requestId,
        userSub,
        result,
      });
      // The filed period keeps its lock for the hold, as the request path keeps it.
      // After the request is marked completed, so the due list cannot hold back the filing's answer.
      if (receiptId) await closeDueListVatRow(userSub, payload.periodEnd, payload.clientId);

      logger.info({ message: "Successfully processed SQS message", requestId });
    },
    onTerminalError: async (error, { userId: userSub, requestId, payload }) => {
      if (payload) {
        await releaseSubmissionLock(userSub, vatSubmissionLockId(payload.vatNumber, payload.periodKey), requestId, asyncRequestsTableName);
      }
      await recordSubmissionFailure({
        failure: "internal-error",
        summary: "VAT return failed in the background worker",
        userSub,
      });
      await asyncApiServices.error({
        asyncRequestsTableName,
        requestId,
        userSub,
        error,
      });
    },
  });
}

// Service adaptor for aware of the downstream service but not the consuming Lambda's incoming/outgoing HTTP request/response
// trace: 9
export async function submitVat(
  periodKey,
  vatReturnData,
  vatNumber,
  hmrcAccount,
  hmrcAccessToken,
  govClientHeaders,
  auditForUserSub,
  govTestScenarioHeader,
  runFraudPreventionHeaderValidation = false,
  requestId = undefined,
  traceparent = undefined,
  correlationId = undefined,
  clientId = undefined,
  fillSource = undefined,
) {
  // Validate fraud prevention headers for synthetic accounts
  if (hmrcAccount === "synthetic" && runFraudPreventionHeaderValidation) {
    logger.info({ message: "Validating fraud prevention headers for synthetic account", hmrcAccount, runFraudPreventionHeaderValidation });
    try {
      await validateFraudPreventionHeaders(hmrcAccessToken, govClientHeaders, auditForUserSub, requestId, traceparent, correlationId);
    } catch (error) {
      logger.error({ message: `Error validating fraud prevention headers: ${error.message}` });
    }
  } else {
    logger.info({
      message: "Skipping fraud prevention header validation for HMRC API request",
      hmrcAccount,
      runFraudPreventionHeaderValidation,
    });
  }

  // Use the pre-built VAT return data (supports both legacy and 9-box formats)
  const hmrcRequestBody = {
    ...vatReturnData,
    periodKey, // Ensure normalized period key is used
  };
  let hmrcResponseBody;
  let hmrcResponse = {};

  const hmrcBase = hmrcAccount === "synthetic" ? process.env.HMRC_SANDBOX_BASE_URI : process.env.HMRC_BASE_URI;
  const hmrcRequestUrl = `${hmrcBase}/organisations/vat/${vatNumber}/returns`;
  /* v8 ignore start */
  if (govTestScenarioHeader === "SUBMIT_HMRC_API_HTTP_500") {
    logger.error({ message: `Simulated server error for testing scenario: ${govTestScenarioHeader}` });
    hmrcResponse.ok = false;
    hmrcResponse.status = 500;
  } else if (govTestScenarioHeader === "SUBMIT_HMRC_API_HTTP_503") {
    logger.error({ message: `Simulated server unavailable for testing scenario: ${govTestScenarioHeader}` });
    hmrcResponse.ok = false;
    hmrcResponse.status = 503;
  } else {
    if (govTestScenarioHeader === "SUBMIT_HMRC_API_HTTP_SLOW_10S") {
      // Strip Gov-Test-Scenario from headers to avoid triggering reject from HMRC
      delete hmrcRequestHeaders["Gov-Test-Scenario"];
      delete govClientHeaders["Gov-Test-Scenario"];
      const slowTime = 10000;
      logger.warn({ message: `Simulating slow HMRC API response for testing scenario (waiting...): ${govTestScenarioHeader}`, slowTime });
      await new Promise((resolve) => setTimeout(resolve, slowTime));
      logger.warn({ message: `Simulating slow HMRC API response for testing scenario (waited): ${govTestScenarioHeader}`, slowTime });
    }
    // trace: 10
    const hmrcRequestHeaders = buildHmrcHeaders(
      hmrcAccessToken,
      govClientHeaders,
      govTestScenarioHeader,
      requestId,
      traceparent,
      correlationId,
      "1.0",
    );
    /* v8 ignore stop */
    logHmrcRequestDetails(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody);
    const httpResult = await hmrcHttpPost(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody, auditForUserSub);
    logger.info({ message: `Received HMRC response: ${JSON.stringify(httpResult.hmrcResponse)}`, httpResult });
    hmrcResponse = httpResult.hmrcResponse;
    hmrcResponseBody = httpResult.hmrcResponseBody;
  }

  await warmOperators();
  const actor = resolveActorClass();
  if (hmrcResponse.ok) {
    emitSubmissionMetric("VatSubmissionSuccess", actor);
    await publishActivityEvent({
      event: "vat-return-submitted",
      summary: "VAT return submitted",
      actor,
      userSub: auditForUserSub,
      clientId,
      detail: { fillSource: fillSource?.route },
    });
    const { chargeTokenOnSuccess } = await import("../../services/tokenEnforcement.js");
    await chargeTokenOnSuccess(auditForUserSub, "submit-vat");
  } else {
    const shouldEmitMetric = shouldEmitFailureMetric(hmrcResponse.status);
    await recordSubmissionFailure({
      failure: "hmrc-rejected",
      summary: "VAT return rejected by HMRC",
      userSub: auditForUserSub,
      detail: { hmrcStatus: hmrcResponse.status },
      emitMetric: shouldEmitMetric,
      clientId,
    });
  }

  return { hmrcRequestBody, receipt: hmrcResponseBody, hmrcResponse, hmrcResponseBody, hmrcRequestUrl };
}

function logHmrcRequestDetails(hmrcRequestUrl, hmrcRequestHeaders, govClientHeaders, hmrcRequestBody) {
  logger.info({
    message: `Request to POST ${hmrcRequestUrl}`,
    url: hmrcRequestUrl,
    headers: {
      ...hmrcRequestHeaders,
      ...govClientHeaders,
    },
    body: hmrcRequestBody,
    environment: {
      // nodeEnv: process.env.NODE_ENV,
    },
  });
}
