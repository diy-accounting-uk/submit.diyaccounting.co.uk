// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/cis-from-book.test.js

import { describe, test, expect } from "vitest";
import { cisDeductionsFromLines, receiptDatesByReference, taxMonthOf, taxYearOf } from "../public/lib/cis-from-book.js";

const sale = (postingDate, amount, customer, deduction) => ({
  sourceJournalID: "sales",
  postingDate,
  amount,
  detailComment: customer,
  ...(deduction === undefined ? {} : { "diya-gl:cisDeduction": deduction }),
});

describe("the CIS deductions a self-employed book holds", () => {
  test("a date falls in the tax month from the 6th to the 5th, and the tax year from 6 April", () => {
    expect(taxMonthOf("2025-05-05")).toEqual({ deductionFromDate: "2025-04-06", deductionToDate: "2025-05-05" });
    expect(taxMonthOf("2025-05-06")).toEqual({ deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05" });
    expect(taxMonthOf("2026-01-02")).toEqual({ deductionFromDate: "2025-12-06", deductionToDate: "2026-01-05" });
    expect(taxYearOf("2026-04-05")).toBe("2025-26");
    expect(taxYearOf("2026-04-06")).toBe("2026-27");
  });

  test("groups each contractor's deductions and gross pay by tax month, and leaves out other sales and other years", () => {
    const lines = [
      sale("2025-04-20", 1000, "Hartley Groundworks", 200),
      sale("2025-05-02", 500, "Hartley Groundworks", 100),
      sale("2025-05-12", 800.5, "Hartley Groundworks", 160.1),
      sale("2025-06-01", 300, "Pennine Roofing", 60),
      sale("2025-06-03", 950, "A walk-in customer"),
      sale("2026-04-10", 400, "Hartley Groundworks", 80),
      {
        "sourceJournalID": "purchases",
        "postingDate": "2025-06-01",
        "amount": 90,
        "detailComment": "A subcontractor",
        "diya-gl:cisDeduction": 18,
      },
    ];

    expect(cisDeductionsFromLines(lines, "2025-26")).toEqual([
      {
        contractorName: "Hartley Groundworks",
        fromDate: "2025-04-06",
        toDate: "2026-04-05",
        periodData: [
          { deductionFromDate: "2025-04-06", deductionToDate: "2025-05-05", deductionAmount: 300, grossAmountPaid: 1500 },
          { deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05", deductionAmount: 160.1, grossAmountPaid: 800.5 },
        ],
      },
      {
        contractorName: "Pennine Roofing",
        fromDate: "2025-04-06",
        toDate: "2026-04-05",
        periodData: [{ deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05", deductionAmount: 60, grossAmountPaid: 300 }],
      },
    ]);
  });

  test("is empty for a book with no CIS deduction in the year", () => {
    expect(cisDeductionsFromLines([sale("2025-06-03", 950, "A walk-in customer")], "2025-26")).toEqual([]);
  });

  test("takes a credit note's deduction and amount off its month, and leaves out a month that comes to nothing", () => {
    const lines = [
      sale("2025-07-10", 1000, "Hartley Groundworks", 200),
      { ...sale("2025-07-20", 250, "Hartley Groundworks", 50), documentType: "credit-note" },
      sale("2025-08-10", 400, "Hartley Groundworks", 80),
      { ...sale("2025-08-12", 400, "Hartley Groundworks", 80), documentType: "credit-note" },
    ];

    expect(cisDeductionsFromLines(lines, "2025-26")[0].periodData).toEqual([
      { deductionFromDate: "2025-07-06", deductionToDate: "2025-08-05", deductionAmount: 150, grossAmountPaid: 750 },
    ]);
  });

  test("puts a deduction in the month the contractor paid, when a debtor receipt carries the invoice's reference", () => {
    const invoice = { ...sale("2025-05-28", 1000, "Hartley Groundworks", 200), documentType: "invoice", documentReference: "INV-17" };
    const receipt = {
      "sourceJournalID": "bank",
      "postingDate": "2025-06-10",
      "amount": 800,
      "detailComment": "Hartley Groundworks",
      "documentType": "bank-statement",
      "documentReference": "INV-17",
      "diya-gl:bankCode": "DR",
    };
    const unlinked = { ...sale("2025-05-28", 500, "Pennine Roofing", 100), documentReference: "INV-18" };

    expect(receiptDatesByReference([invoice, receipt, unlinked])).toEqual(new Map([["INV-17", "2025-06-10"]]));
    const months = cisDeductionsFromLines([invoice, receipt, unlinked], "2025-26");
    expect(months[0].periodData[0]).toMatchObject({ deductionFromDate: "2025-06-06", deductionToDate: "2025-07-05" });
    expect(months[1].periodData[0]).toMatchObject({ deductionFromDate: "2025-05-06", deductionToDate: "2025-06-05" });
  });

  test("counts a deduction in the tax year the contractor paid, not the year of the invoice", () => {
    const invoice = { ...sale("2026-04-01", 1000, "Hartley Groundworks", 200), documentReference: "INV-30" };
    const receipt = {
      "sourceJournalID": "bank",
      "postingDate": "2026-04-08",
      "amount": 800,
      "documentReference": "INV-30",
      "diya-gl:bankCode": "DR",
    };

    expect(cisDeductionsFromLines([invoice, receipt], "2025-26")).toEqual([]);
    expect(cisDeductionsFromLines([invoice, receipt], "2026-27")[0].periodData[0].deductionFromDate).toBe("2026-04-06");
  });
});
