// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/companiesHouseSubmissionInProgress.js
// What a submit Lambda records before it posts a Companies House envelope, so the outcome can be
// recorded after the reader has left the page.

import { putAsyncRequest, claimSubmissionLock, holdSubmissionLock, releaseSubmissionLock } from "../data/dynamoDbAsyncRequestRepository.js";
import { http409ConflictResponse } from "../lib/httpResponseHelper.js";
import { FILING_STATE_RETENTION, NO_STATUS_AFTER_MS } from "../data/dynamoDbCompaniesHouseFilingStateRepository.js";
import { putPendingFiling } from "../data/dynamoDbCompaniesHousePendingFilerRepository.js";

// A submission number as allocateSubmissionNumber makes it: six base36 characters. A lock passes to
// the submission number once the envelope is recorded; until then the claiming request's id holds it.
const SUBMISSION_NUMBER_PATTERN = /^[0-9A-Z]{6}$/;

function asyncRequestsTableName() {
  return process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME;
}

/**
 * The lock one Companies House filing of a kind for a company takes (and for a period, for accounts),
 * so a second filing of the same while the first is with Companies House is refused.
 * @param {{kind: string, companyNumber: string, period?: string}} filing
 */
export function companiesHouseFilingLockId({ kind, companyNumber, period }) {
  return ["lock#ch", kind, companyNumber, ...(period ? [period] : [])].join("#");
}

/**
 * Take the lock of a filing before its fee, its tokens or its submission number: answers a 409
 * when another request holds it, or null when this request now does. A holder Companies House has
 * decided gives the lock back when its decision is recorded (the page poll or the presenter poll),
 * so the 409 asks the customer to wait for the earlier filing's result. The lock object carries the
 * claim to recordSubmissionInProgress, which hands it to the submission, and to releaseFilingLock.
 * @param {{userSub: string, lockId: string, requestId: string}} lock - claimed and owner are set here
 * @param {{request: object, responseHeaders: object}} context
 * @returns {Promise<object|null>}
 */
export async function refuseWhileFilingInProgress(lock, { request, responseHeaders }) {
  const claim = await claimSubmissionLock(lock.userSub, lock.lockId, lock.requestId, asyncRequestsTableName());
  if (claim.claimed) {
    lock.claimed = true;
    lock.owner = lock.requestId;
    return null;
  }
  return http409ConflictResponse({
    request,
    headers: { ...responseHeaders },
    message:
      "An earlier filing of this is with Companies House. Wait for its result, then try again if you need to. Nothing more has been sent.",
    // The page asks the status route about the earlier submission once, which records a decision
    // and gives the lock back; a holder not yet submitted is not named.
    error: {
      code: "COMPANIES_HOUSE_FILING_IN_PROGRESS",
      ...(SUBMISSION_NUMBER_PATTERN.test(claim.heldBy ?? "") ? { submissionNumber: claim.heldBy } : {}),
    },
  });
}

/**
 * Give a filing's lock back: once nothing reached Companies House, or the gateway refused the
 * envelope at once.
 * @param {{claimed?: boolean, userSub: string, lockId: string, owner: string}} lock
 */
export async function releaseFilingLock(lock) {
  if (!lock?.claimed) return;
  await releaseSubmissionLock(lock.userSub, lock.lockId, lock.owner, asyncRequestsTableName());
}

/**
 * Record a submission before its envelope goes to the gateway: the filer's pending request, kept
 * as long as Companies House may take to decide it, and, for a filing under our presenter, the
 * filing state the presenter poll finds the filer from. A filing under the customer's own presenter
 * is answered only to that presenter, so the page poll alone can record its outcome.
 *
 * @param {object} input
 * @param {string} input.userSub
 * @param {string} input.submissionNumber
 * @param {string} input.kind - a key of COMPANIES_HOUSE_FORMS in web/public/lib/companies-house-forms.js
 * @param {object} [input.data] - the fields the final status is recorded from (filed document, charge, language)
 * @param {boolean} input.underOwnPresenter
 * @param {object} [input.lock] - the claimed lock: it passes to the submission number and holds as long as the request is kept, and the request names it, so the final status gives it back
 */
export async function recordSubmissionInProgress({ userSub, submissionNumber, kind, data = {}, underOwnPresenter, lock }) {
  const held = lock?.claimed
    ? await holdSubmissionLock(
        userSub,
        lock.lockId,
        lock.owner,
        { holder: submissionNumber, lockedUntil: new Date(Date.now() + NO_STATUS_AFTER_MS).toISOString() },
        asyncRequestsTableName(),
      )
    : false;
  if (held) lock.owner = submissionNumber;
  await putAsyncRequest(
    userSub,
    submissionNumber,
    "pending",
    { ...data, kind, ...(held ? { filingLockId: lock.lockId } : {}) },
    process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME,
    FILING_STATE_RETENTION,
  );
  if (!underOwnPresenter) await putPendingFiling({ submissionNumber, userSub, kind });
}

/**
 * Mark a pending filing whose envelope left with no answer from the gateway. The page poll may
 * then find that Companies House never received it, and tell the reader to file again.
 *
 * @param {object} input
 * @param {string} input.userSub
 * @param {string} input.submissionNumber
 * @param {string} input.kind
 * @param {object} [input.data] - the same fields recordSubmissionInProgress kept
 * @param {object} [input.lock] - the lock the submission holds, which the request goes on naming
 */
export async function recordOutcomeUnknown({ userSub, submissionNumber, kind, data = {}, lock }) {
  await putAsyncRequest(
    userSub,
    submissionNumber,
    "pending",
    { ...data, kind, outcomeUnknown: true, ...(lock?.owner === submissionNumber ? { filingLockId: lock.lockId } : {}) },
    process.env.COMPANIES_HOUSE_ACCOUNTS_ASYNC_REQUESTS_TABLE_NAME,
    FILING_STATE_RETENTION,
  );
}
