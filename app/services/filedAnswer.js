// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/filedAnswer.js
// Kept apart from filedReceipt.js, whose receipt store reads the receipts table name: a route that
// only shapes its answer then needs no receipts table wired to its Lambda.

/**
 * A filing route's answer to the page: what HMRC accepted, HMRC's reference for the call (its X-CorrelationId
 * response header) and the stored receipt's id, so the page's result can name the reference and link the receipt.
 * receiptMissing says that HMRC accepted the filing and no receipt of it is stored.
 * A result with no answer from HMRC filed nothing that we know of, so its answer is a failure and never a 200.
 * @param {object|undefined} accepted - the filed figures or HMRC's answer
 * @param {{hmrcResponse?: {headers?: object}, receiptId?: string, receiptMissing?: boolean}} result - the route's stored result
 * @returns {object}
 */
export function filedAnswer(accepted, result) {
  if (!result.hmrcResponse) return { statusCode: 500, message: "Internal server error" };
  return {
    ...accepted,
    correlationId: result.hmrcResponse.headers?.["x-correlationid"] ?? null,
    ...(result.receiptId ? { receiptId: result.receiptId } : {}),
    ...(result.receiptMissing ? { receiptMissing: true } : {}),
  };
}
