// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/itsa-accounts.test.js

import { describe, test, expect } from "vitest";
import {
  getBalanceAndTransactionsForScenario,
  getChargeHistoryForScenario,
  getPaymentsAndAllocationsForScenario,
  getPenaltiesForScenario,
} from "@app/http-simulator/scenarios/itsa-accounts.js";

const DAYS = ["2026-12-07", "2027-01-15", "2027-04-05", "2027-04-06", "2027-07-30", "2028-02-29"];
const at = (day) => new Date(`${day}T12:00:00Z`);
const PENALTY_SCENARIOS = [
  undefined,
  "LATE_SUBMISSION",
  "LATE_PAYMENT",
  "MULTIPLE_PENALTIES",
  "MULTIPLE_LATE_PAYMENT_PENALTIES",
  "MULTIPLE_INACTIVE_LATE_SUBMISSION_PENALTIES",
  "THRESHOLD_LATE_SUBMISSION_PENALTIES",
  "CHARGE_LATE_SUBMISSION_PENALTIES",
];

function amounts(value, found = []) {
  if (Array.isArray(value)) value.forEach((entry) => amounts(entry, found));
  else if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "number" && /amount|balance|total|credit|charge$/i.test(key)) found.push(entry);
      else amounts(entry, found);
    }
  }
  return found;
}

describe("http-simulator/scenarios/itsa-accounts", () => {
  describe.each(DAYS)("on %s", (day) => {
    const today = at(day);
    const balance = getBalanceAndTransactionsForScenario(undefined, today).body;
    const payments = getPaymentsAndAllocationsForScenario(undefined, today).body;
    const history = getChargeHistoryForScenario(undefined, today).body;

    test("every amount is a sole trader's size, under five thousand pounds", () => {
      const all = [balance, payments, history, ...PENALTY_SCENARIOS.map((name) => getPenaltiesForScenario(name, today).body)].flatMap(
        (body) => amounts(body),
      );
      expect(all.length).toBeGreaterThan(20);
      for (const amount of all) expect(amount).toBeLessThan(5000);
    });

    test("the payment, its charge and the charge's history are in the past", () => {
      const [payment] = payments.payments;
      expect(payment.transactionDate < day).toBe(true);
      expect(payment.allocations[0].dueDate < payment.transactionDate).toBe(true);
      expect(balance.balanceDetails.earliestPaymentDateOverdue < day).toBe(true);
      expect(history.chargeHistoryDetails[0].changeDate < day).toBe(true);
    });

    test("the next payment on account falls due after the day, on 31 January or 31 July", () => {
      const next = balance.documentDetails.at(-1).documentDueDate;
      expect(next > day).toBe(true);
      expect(next.slice(5)).toMatch(/^(01|07)-31$/);
    });

    test("an amount payable now is due within 30 days, and the overdue amount is owed", () => {
      const { payableAmount, payableDueDate, overdueAmount } = balance.balanceDetails;
      const daysToNext = (Date.parse(balance.documentDetails.at(-1).documentDueDate) - Date.parse(day)) / 86_400_000;
      expect(payableAmount > 0).toBe(daysToNext <= 30);
      expect(payableDueDate !== undefined).toBe(payableAmount > 0);
      expect(overdueAmount).toBeGreaterThan(0);
    });

    test("the counting penalty point is active, unexpired and under no upheld appeal", () => {
      const { details, summary } = getPenaltiesForScenario(undefined, today).body.lateSubmissionPenalty;
      const active = details.filter((detail) => detail.penaltyStatus === "active");
      expect(active).toHaveLength(summary.activePenaltyPoints);
      for (const point of active) {
        expect(point.penaltyExpiryDate > day).toBe(true);
        expect((point.appealInformation || []).map((appeal) => appeal.status)).not.toContain("appeal-upheld");
      }
      for (const point of details.filter((detail) => detail.penaltyStatus === "inactive")) {
        expect(point.penaltyExpiryDate < day).toBe(true);
      }
    });

    test.each(PENALTY_SCENARIOS)("every penalty row of %s has its type, and its late update was due before the day", (scenario) => {
      const body = getPenaltiesForScenario(scenario, today).body;
      const lateSubmissions = body.lateSubmissionPenalty?.details || [];
      const latePayments = body.latePaymentPenalty?.details || [];
      for (const row of lateSubmissions) {
        expect(["point", "threshold", "charge"]).toContain(row.penaltyCategory);
        expect(row.penaltyOrder).toMatch(/^\d{2}$/);
        expect(row.lateSubmissions[0].taxPeriodDueDate < day).toBe(true);
        if (row.chargeAmount !== undefined) expect(row.penaltyCategory).not.toBe("point");
      }
      for (const row of latePayments) expect(["lpp1", "lpp2"]).toContain(row.penaltyCategory);
    });
  });
});
