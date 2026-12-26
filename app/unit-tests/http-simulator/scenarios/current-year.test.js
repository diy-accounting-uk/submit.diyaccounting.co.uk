// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/current-year.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getObligationsForScenario, isValidPeriodKeyFormat } from "@app/http-simulator/scenarios/obligations.js";
import { getLiabilitiesForScenario } from "@app/http-simulator/scenarios/liabilities.js";
import { getPenaltiesForScenario } from "@app/http-simulator/scenarios/penalties.js";

const SCENARIO = "CURRENT_YEAR";
const VRN = "423456789";

const answers = () => ({
  obligations: getObligationsForScenario(SCENARIO, VRN).obligations,
  liabilities: getLiabilitiesForScenario(SCENARIO).liabilities,
  penalties: getPenaltiesForScenario(SCENARIO),
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the VAT account of the year to today", () => {
  test("has the quarter in progress open, the filed ones before it, and a point for the late one", () => {
    vi.setSystemTime(new Date("2031-12-20T09:00:00Z"));
    const { obligations, liabilities, penalties } = answers();
    expect(obligations.map(({ periodKey, ...rest }) => rest)).toEqual([
      { start: "2031-01-01", end: "2031-03-31", due: "2031-05-07", status: "F", received: "2031-05-12" },
      { start: "2031-04-01", end: "2031-06-30", due: "2031-08-07", status: "F", received: "2031-08-04" },
      { start: "2031-07-01", end: "2031-09-30", due: "2031-11-07", status: "F", received: "2031-11-04" },
      { start: "2031-10-01", end: "2031-12-31", due: "2032-02-07", status: "O" },
    ]);
    expect(liabilities.map(({ taxPeriod, due, outstandingAmount }) => [taxPeriod.from, taxPeriod.to, due, outstandingAmount])).toEqual([
      ["2031-01-01", "2031-03-31", "2031-05-07", 0],
      ["2031-04-01", "2031-06-30", "2031-08-07", 0],
      ["2031-07-01", "2031-09-30", "2031-11-07", 0],
    ]);
    expect(penalties.lateSubmissionPenalty.summary).toMatchObject({ activePenaltyPoints: 1, periodOfComplianceAchievement: "2032-05-31" });
    expect(penalties.lateSubmissionPenalty.details).toMatchObject([
      { penaltyCategory: "point", penaltyCreationDate: "2031-05-08", penaltyExpiryDate: "2033-05-31" },
    ]);
  });

  test("owes the amount of a return that is filed and not due yet", () => {
    vi.setSystemTime(new Date("2031-11-05T09:00:00Z"));
    const { liabilities } = answers();
    expect(liabilities).toHaveLength(3);
    expect(liabilities.at(-1).outstandingAmount).toBe(liabilities.at(-1).originalAmount);
    expect(liabilities.at(-1).outstandingAmount).toBeGreaterThan(0);
  });

  test("agrees with itself on each day of a leap year", () => {
    for (let day = Date.UTC(2028, 0, 1); day < Date.UTC(2029, 0, 1); day += 86_400_000) {
      vi.setSystemTime(day);
      const today = new Date(day).toISOString().slice(0, 10);
      const { obligations, liabilities, penalties } = answers();
      const filed = obligations.filter(({ status }) => status === "F");
      expect(obligations).toHaveLength(4);
      expect(obligations.at(-1).start <= today && today <= obligations.at(-1).end).toBe(true);
      expect(obligations.at(-1).status).toBe("O");
      expect(filed.every(({ received }) => received <= today)).toBe(true);
      expect(obligations.every(({ status, due }) => status === "F" || due >= today)).toBe(true);
      expect(liabilities.map(({ taxPeriod }) => taxPeriod.to)).toEqual(filed.map(({ end }) => end));
      expect(filed.filter(({ received, due }) => received > due)).toHaveLength(penalties.lateSubmissionPenalty.summary.activePenaltyPoints);
      expect(penalties.lateSubmissionPenalty.details[0].penaltyCreationDate <= today).toBe(true);
      expect(penalties.lateSubmissionPenalty.details[0].penaltyExpiryDate > today).toBe(true);
    }
  });

  test("keeps the period keys of the VAT registration number", () => {
    vi.setSystemTime(new Date("2031-12-20T09:00:00Z"));
    const keys = answers().obligations.map(({ periodKey }) => periodKey);
    expect(keys.every(isValidPeriodKeyFormat)).toBe(true);
    expect(answers().obligations.map(({ periodKey }) => periodKey)).toEqual(keys);
  });
});
