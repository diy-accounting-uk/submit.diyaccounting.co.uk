// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/quarterlyReceipt.test.js

import { describe, expect, test } from "vitest";
import { quarterlyReceipt } from "@app/services/quarterlyReceipt.js";

const WHO = { nino: "AB123456C", businessId: "XAIS12345678910", taxYear: "2025-26", hmrcAccessToken: "secret" };

describe("the receipt of a quarterly update", () => {
  test("keeps the figures sent, HMRC's reference and the period of a self-employment update", () => {
    const sent = { periodDates: { periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" }, periodIncome: { turnover: 9200 } };
    const payload = { ...WHO, periodStartDate: "2025-04-06", periodEndDate: "2025-07-05" };
    const kept = quarterlyReceipt({ payload, periodSummary: { model: "cumulative" }, sent, headers: { "x-correlationid": "c-1" } });
    expect(kept).toEqual({
      receipt: { businessId: "XAIS12345678910", taxYear: "2025-26", model: "cumulative", ...sent, correlationId: "c-1" },
      receiptPeriod: { start: "2025-04-06", end: "2025-07-05" },
    });
  });

  test("names the submission of a property amendment, which has no dates of its own", () => {
    const sent = { ukNonFhlProperty: { income: { periodAmount: 1000 } } };
    const kept = quarterlyReceipt({ payload: { ...WHO, submissionId: "sub-1" }, periodSummary: { model: "dated" }, sent, headers: {} });
    expect(kept).toEqual({
      receipt: { businessId: "XAIS12345678910", taxYear: "2025-26", submissionId: "sub-1", model: "dated", ...sent },
    });
  });

  test("takes the dates of a property update, and copes with an empty answer of HMRC", () => {
    const payload = { ...WHO, fromDate: "2025-04-06", toDate: "2025-07-05" };
    const kept = quarterlyReceipt({ payload, periodSummary: undefined, sent: { ukProperty: {} }, headers: {} });
    expect(kept.receiptPeriod).toEqual({ start: "2025-04-06", end: "2025-07-05" });
    expect(kept.receipt).toEqual({ businessId: "XAIS12345678910", taxYear: "2025-26", ukProperty: {} });
  });
});
