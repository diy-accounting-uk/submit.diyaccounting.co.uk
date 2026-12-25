// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/quarterlyReceipt.js
// The receipt of an Income Tax quarterly update: HMRC answers one with an ID or with nothing, so the receipt
// keeps the figures that were sent, and the person has a copy of what HMRC accepted.

import { receiptPeriodOf } from "./filedReceipt.js";

/**
 * What a quarterly update or its amendment gives recordFiledReceipt. The National Insurance number stays out.
 * @param {object} filing
 * @param {{businessId: string, taxYear: string, periodId?: string, submissionId?: string}} filing.payload - the request
 *   of the person: who filed, and which period an amendment is for
 * @param {object} filing.periodSummary - the model of the tax year, and what HMRC answered
 * @param {object} filing.sent - the body that HMRC accepted
 * @param {Object<string, string>} filing.headers - of HMRC's response, by lowercase name
 * @returns {{receipt: object, receiptPeriod?: {start?: string, end: string}}}
 */
export function quarterlyReceipt({ payload, periodSummary, sent, headers }) {
  const { businessId, taxYear, periodId, submissionId } = payload;
  const correlationId = headers["x-correlationid"];
  const start = payload.periodStartDate ?? payload.fromDate;
  const end = payload.periodEndDate ?? payload.toDate;
  return {
    receipt: {
      businessId,
      taxYear,
      ...(periodId ? { periodId } : {}),
      ...(submissionId ? { submissionId } : {}),
      ...periodSummary,
      ...sent,
      ...(correlationId ? { correlationId } : {}),
    },
    ...(end ? { receiptPeriod: receiptPeriodOf(start, end) } : {}),
  };
}
