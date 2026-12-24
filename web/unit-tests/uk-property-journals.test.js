// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/uk-property-journals.test.js

import { describe, expect, test } from "vitest";
import { adjustmentsFromJournals, annualJournalLines } from "../public/lib/uk-property-journals.js";

const FIELD = "diya-gl:ukPropertyField";
const BOOK = {
  accounts: {
    sales: {
      4000: { [FIELD]: "income.periodAmount" },
      4001: { [FIELD]: "income.taxDeducted" },
      4002: {},
      4006: { [FIELD]: "adjustments.privateUseAdjustment" },
    },
    purchases: { 5000: { [FIELD]: "expenses.repairsAndMaintenance" }, 5003: { [FIELD]: "expenses.residentialFinancialCost" } },
  },
};
const PERIOD = { periodStart: "2025-04-06", periodEnd: "2026-04-05", taxYear: "2025-26" };
const line = (accountMainID, amount, debitCreditCode, extra = {}) => ({
  sourceJournalID: "journal",
  postingDate: "2026-04-05",
  accountMainID,
  amount,
  debitCreditCode,
  documentReference: "JNL-1",
  ...extra,
});
const adjust = (lines) => adjustmentsFromJournals(BOOK, lines, PERIOD);

describe("the year-end adjustments from a book's journals", () => {
  test("a credit raises income and a debit raises an expense, under HMRC's names", () => {
    const lines = [line("4000", 10.1, "C"), line("4000", 0.2, "C"), line("4000", 3, "D"), line("5000", 8, "D"), line("5000", 9.5, "C")];
    expect(adjust(lines).adjustments).toEqual({ "income.totalRentsReceived": 7.3, "expenses.repairsAndMaintenance": -1.5 });
  });

  test("the first and the last day count, and the days beside them do not", () => {
    const days = ["2025-04-05", "2025-04-06", "2026-04-05", "2026-04-06"];
    const lines = days.map((postingDate, index) => line("4000", 10 ** index, "C", { postingDate }));
    expect(adjust(lines).adjustments).toEqual({ "income.totalRentsReceived": 110 });
  });

  test("leaves out opening balances, proposed lines, other journals, unmarked accounts and sums of nil", () => {
    const lines = [
      line("4000", 1, "C", { documentReference: "OB-1" }),
      line("4000", 1, "C", { postingStatus: "proposed" }),
      line("4000", 1, "C", { sourceJournalID: "sales" }),
      line("4002", 1, "C"),
      line("5000", 1, "C"),
      line("5000", 1, "D"),
    ];
    expect(adjust(lines)).toEqual({ adjustments: {}, forAnnual: [], notTaken: [] });
  });

  test.each([
    ["2025-26", "2026-04-05", { "expenses.residentialFinancialCost": 30 }, []],
    ["2026-27", "2027-04-05", {}, ["expenses.residentialFinancialCost"]],
  ])("the residential finance costs in %s", (taxYear, periodEnd, adjustments, notTaken) => {
    const book = { accounts: { purchases: { 6503: { [FIELD]: "expenses.residentialFinancialCost" } } } };
    const period = { periodStart: `${taxYear.slice(0, 4)}-04-06`, periodEnd, taxYear };
    const lines = [line("6503", 30, "D", { postingDate: periodEnd })];
    expect(adjustmentsFromJournals(book, lines, period)).toEqual({ adjustments, forAnnual: [], notTaken });
  });

  test("names a field with a journal that HMRC's summary does not take", () => {
    expect(adjust([line("4001", 1, "D")])).toEqual({ adjustments: {}, forAnnual: [], notTaken: ["income.taxDeducted"] });
  });

  test("counts a line net of its VAT for a VAT-registered business, and whole for another", () => {
    const lines = [line("5000", 120, "D", { taxRate: 0.2 })];
    const registered = { ...BOOK, entityInformation: { "diya-gl:vatRegistered": true } };
    expect(adjustmentsFromJournals(registered, lines, PERIOD).adjustments).toEqual({ "expenses.repairsAndMaintenance": 100 });
    expect(adjust(lines).adjustments).toEqual({ "expenses.repairsAndMaintenance": 120 });
  });

  test("changes the one total where HMRC holds one, and leaves the residential finance costs beside it", () => {
    const { adjustments } = adjustmentsFromJournals(BOOK, [line("5000", 25, "D"), line("5003", 9, "D")], PERIOD, { oneTotal: true });
    expect(adjustments).toEqual({ "expenses.consolidatedExpenses": 25, "expenses.residentialFinancialCost": 9 });
  });

  test("a journal on private use goes to the annual submission, a credit as a rise", () => {
    const lines = [line("4006", 120, "C", { entryNumber: "J-1" }), line("5000", 120, "C")];
    expect(adjust(lines).forAnnual).toEqual(["adjustments.privateUseAdjustment"]);
    expect(annualJournalLines(BOOK, lines, PERIOD)).toMatchObject([
      { field: "adjustments.privateUseAdjustment", amount: 120, entryNumber: "J-1" },
    ]);
  });
});
