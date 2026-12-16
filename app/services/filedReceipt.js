// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability SITE-28 Store a filed receipt and email a copy
// - **Use when:** a handler records the receipt of a filing that HMRC or Companies House accepted.
// - **Does:** recordFiledReceipt stores the receipt with putReceipt, then asks for a submission-receipt email. A failed email request never fails the filing. recordFiledReceiptForSubmission does the same for a submission a status poll may record more than once: it reuses the submission's stored receipt and marks the email on the receipt, so the email is asked for once and a stopped record's retry completes it. A new filing handler calls it in place of putReceipt; a source scan test fails on any other importer of putReceipt.
// - **Run:** `import { recordFiledReceipt } from "app/services/filedReceipt.js"`
// - **Entry:** `app/services/filedReceipt.js:recordFiledReceipt`
// - **Files:** app/services/filedReceipt.js, app/unit-tests/services/filedReceipt.test.js, app/unit-tests/putReceiptImporters.test.js
// - **Keywords:** receipt, filed receipt, receipt email, putReceipt, submission receipt
// - **Related:** SITE-27
// @end-capability

// app/services/filedReceipt.js

import { putReceipt, putReceiptIfNew, findReceiptForSubmission, markReceiptStepDone } from "../data/dynamoDbReceiptRepository.js";
import { requestCustomerEmail } from "../lib/customerEmailRequest.js";

/**
 * Store the receipt of a filing, then ask for a copy by email. The receipt write fails the caller
 * as putReceipt does. The email request never throws, so it never fails a filing.
 *
 * @param {Object} params
 * @param {string} params.userSub
 * @param {string} params.receiptId
 * @param {Object} params.receipt
 * @param {string} params.actor
 * @param {string} [params.clientId]
 * @param {string} params.receiptKind - e.g. "vat-return", "itsa-final-declaration", "ct-return"
 * @param {{start?: string, end: string}} [params.receiptPeriod] - the period the filing refers to, when the receipt itself does not hold it
 * @param {boolean} params.synthetic - True when a test or sandbox flow caused the filing
 * @param {"en"|"cy"} [params.language] - "cy" when the reader filed with the Welsh choice: the email is in Welsh
 */
export async function recordFiledReceipt({
  userSub,
  receiptId,
  receipt,
  actor,
  clientId,
  receiptKind,
  receiptPeriod,
  synthetic,
  language,
}) {
  await putReceipt(userSub, receiptId, withReceiptKind(receipt, receiptKind, receiptPeriod), actor, clientId);
  await requestReceiptEmail({ userSub, receiptId, clientId, receiptKind, synthetic, language });
}

/**
 * Store the receipt of one submission that a status poll may record more than once, and ask for
 * its email once. A receipt of the submission already stored (under this receipt id form or an
 * earlier one dated by its record time) is reused as it is. The email is asked for unless the
 * receipt shows it asked for, then the receipt records it, so a record stopped between the two is
 * completed by its retry. A receipt in the earlier id form was emailed when it was stored.
 *
 * @param {Object} params
 * @param {string} params.userSub
 * @param {string} params.submissionNumber
 * @param {string} params.sentAt - ISO time the submission was sent; the new receipt id starts with it
 * @param {Object} params.receipt
 * @param {string} params.actor
 * @param {string} [params.clientId]
 * @param {string} params.receiptKind
 * @param {{start?: string, end: string}} [params.receiptPeriod]
 * @param {boolean} params.synthetic
 * @param {"en"|"cy"} [params.language]
 * @returns {Promise<{receiptId: string, hashedSub: string, tokenChargedAt?: string}>}
 */
export async function recordFiledReceiptForSubmission({
  userSub,
  submissionNumber,
  sentAt,
  receipt,
  actor,
  clientId,
  receiptKind,
  receiptPeriod,
  synthetic,
  language,
}) {
  const receiptId = `${sentAt}-${submissionNumber}`;
  let stored = await findReceiptForSubmission(userSub, submissionNumber, sentAt);
  if (!stored) {
    const hashedSub = await putReceiptIfNew(userSub, receiptId, withReceiptKind(receipt, receiptKind, receiptPeriod), actor, clientId);
    stored = hashedSub ? { receiptId, hashedSub } : await findReceiptForSubmission(userSub, submissionNumber, sentAt);
    if (!stored) throw new Error(`Receipt of submission ${submissionNumber} is neither new nor found`);
  }
  if (!stored.emailRequestedAt) {
    if (stored.receiptId === receiptId) {
      await requestReceiptEmail({ userSub, receiptId, clientId, receiptKind, synthetic, language });
    }
    await markReceiptStepDone(stored.hashedSub, stored.receiptId, "emailRequestedAt");
  }
  return stored;
}

/**
 * The period a filing refers to, as the receipt keeps it: one date for a point in time, a start
 * and an end otherwise; undefined without an end.
 * @param {string} [start] - ISO date
 * @param {string} [end] - ISO date
 * @returns {{start?: string, end: string}|undefined}
 */
export function receiptPeriodOf(start, end) {
  if (!end) return undefined;
  return start && start !== end ? { start, end } : { end };
}

/**
 * A filing route's answer to the page: what HMRC accepted, HMRC's reference for the call (its X-CorrelationId
 * response header) and the stored receipt's id, so the page's result can name the reference and link the receipt.
 * @param {object|undefined} accepted - the filed figures or HMRC's answer
 * @param {{hmrcResponse?: {headers?: object}, receiptId?: string}} result - the route's stored result
 * @returns {object}
 */
export function filedAnswer(accepted, result) {
  return {
    ...accepted,
    correlationId: result.hmrcResponse?.headers?.["x-correlationid"] ?? null,
    ...(result.receiptId ? { receiptId: result.receiptId } : {}),
  };
}

// The receipt keeps the kind of filing it records, and the period when it holds none of its own, so
// the receipts list can name both.
function withReceiptKind(receipt, receiptKind, receiptPeriod) {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) return receipt;
  return { ...receipt, ...(receiptKind ? { receiptKind } : {}), ...(receiptPeriod ? { receiptPeriod } : {}) };
}

async function requestReceiptEmail({ userSub, receiptId, clientId, receiptKind, synthetic, language }) {
  const data = { receiptId, receiptKind, clientId, ...(language === "cy" ? { language } : {}) };
  await requestCustomerEmail({ kind: "submission-receipt", userSub, synthetic, data });
}
