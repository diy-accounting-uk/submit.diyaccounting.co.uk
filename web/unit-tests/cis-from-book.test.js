// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/cis-from-book.test.js

import { describe, test, expect } from "vitest";
import { cisDeductionsFromLines, taxMonthOf, taxYearOf } from "../public/lib/cis-from-book.js";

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
});
