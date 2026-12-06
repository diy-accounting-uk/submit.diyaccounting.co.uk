// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/obligationFormatter.test.js

import { describe, test, expect } from "vitest";
import {
  formatObligationForDisplay,
  formatObligationsForSelection,
  filterOpenObligations,
  getPeriodKeyFromSelection,
  findObligationByDateRange,
  obligationLookupWindow,
  daysInRange,
  HMRC_OBLIGATION_RANGE_MAX_DAYS,
  describeObligationPeriod,
  syntheticPeriodKeys,
} from "@app/lib/obligationFormatter.js";

describe("obligationFormatter", () => {
  const sampleObligation = {
    start: "2024-01-01",
    end: "2024-03-31",
    due: "2024-05-07",
    status: "O",
    periodKey: "24A1",
    received: null,
  };

  const fulfilledObligation = {
    start: "2023-10-01",
    end: "2023-12-31",
    due: "2024-02-07",
    status: "F",
    periodKey: "23D1",
    received: "2024-01-15",
  };

  describe("formatObligationForDisplay", () => {
    test("formats obligation with hidden period key", () => {
      const result = formatObligationForDisplay(sampleObligation);

      expect(result._periodKey).toBe("24A1");
      expect(result.id).toBe("24A1");
      expect(result.displayName).toContain("Jan");
      expect(result.displayName).toContain("Mar");
      expect(result.displayName).toContain("2024");
      expect(result.startDate).toBe("2024-01-01");
      expect(result.endDate).toBe("2024-03-31");
      expect(result.dueDate).toBe("2024-05-07");
      expect(result.status).toBe("O");
      expect(result.statusDisplay).toBe("Open");
    });

    test("formats fulfilled obligation", () => {
      const result = formatObligationForDisplay(fulfilledObligation);

      expect(result.status).toBe("F");
      expect(result.statusDisplay).toBe("Submitted");
      expect(result.receivedDate).toBe("2024-01-15");
    });

    test("handles missing due date", () => {
      const obligation = { ...sampleObligation, due: null };
      const result = formatObligationForDisplay(obligation);

      expect(result.dueDate).toBeNull();
      expect(result.dueDateFormatted).toBeNull();
    });
  });

  describe("formatObligationsForSelection", () => {
    test("formats and sorts obligations by end date descending", () => {
      const obligations = [fulfilledObligation, sampleObligation];
      const result = formatObligationsForSelection(obligations);

      expect(result).toHaveLength(2);
      // More recent obligation (2024 Q1) should be first
      expect(result[0]._periodKey).toBe("24A1");
      expect(result[1]._periodKey).toBe("23D1");
    });

    test("returns empty array for non-array input", () => {
      expect(formatObligationsForSelection(null)).toEqual([]);
      expect(formatObligationsForSelection(undefined)).toEqual([]);
      expect(formatObligationsForSelection("invalid")).toEqual([]);
    });

    test("handles empty array", () => {
      expect(formatObligationsForSelection([])).toEqual([]);
    });
  });

  describe("filterOpenObligations", () => {
    test("filters to only open obligations", () => {
      const formatted = formatObligationsForSelection([sampleObligation, fulfilledObligation]);
      const result = filterOpenObligations(formatted);

      expect(result).toHaveLength(1);
      expect(result[0]._periodKey).toBe("24A1");
      expect(result[0].status).toBe("O");
    });

    test("returns empty array when no open obligations", () => {
      const formatted = formatObligationsForSelection([fulfilledObligation]);
      const result = filterOpenObligations(formatted);

      expect(result).toHaveLength(0);
    });
  });

  describe("getPeriodKeyFromSelection", () => {
    test("extracts hidden period key", () => {
      const formatted = formatObligationForDisplay(sampleObligation);
      const periodKey = getPeriodKeyFromSelection(formatted);

      expect(periodKey).toBe("24A1");
    });
  });

  describe("findObligationByDateRange", () => {
    const quarters = [
      { periodKey: "26A1", start: "2026-02-01", end: "2026-04-30", status: "O" },
      { periodKey: "26A2", start: "2026-05-01", end: "2026-07-31", status: "O" },
      { periodKey: "25D1", start: "2025-11-01", end: "2026-01-31", status: "F", received: "2026-02-20" },
    ];

    test("matches exact boundaries", () => {
      expect(findObligationByDateRange(quarters, "2026-02-01", "2026-04-30").periodKey).toBe("26A1");
    });

    test("matches when each boundary is a day out", () => {
      expect(findObligationByDateRange(quarters, "2026-02-02", "2026-05-01").periodKey).toBe("26A1");
    });

    test("matches an ISO timestamp against a plain date", () => {
      const timestamped = [{ periodKey: "26A1", start: "2026-02-01T00:00:00Z", end: "2026-04-30T00:00:00Z", status: "O" }];
      expect(findObligationByDateRange(timestamped, "2026-02-01", "2026-04-30").periodKey).toBe("26A1");
    });

    test("returns the fulfilled obligation when that is what the dates point at", () => {
      const match = findObligationByDateRange(quarters, "2025-11-01", "2026-01-31");
      expect(match.periodKey).toBe("25D1");
      expect(match.status).toBe("F");
    });

    test("prefers the open obligation when two are equally close", () => {
      const overlapping = [
        { periodKey: "26F1", start: "2026-02-01", end: "2026-04-30", status: "F", received: "2026-05-11" },
        { periodKey: "26O1", start: "2026-02-01", end: "2026-04-30", status: "O" },
      ];
      expect(findObligationByDateRange(overlapping, "2026-02-01", "2026-04-30").periodKey).toBe("26O1");
    });

    test("does not reach a neighbouring period", () => {
      expect(findObligationByDateRange(quarters, "2026-02-10", "2026-05-10")).toBeNull();
    });

    test("returns null for an empty or unusable obligation list", () => {
      expect(findObligationByDateRange([], "2026-02-01", "2026-04-30")).toBeNull();
      expect(findObligationByDateRange(null, "2026-02-01", "2026-04-30")).toBeNull();
      expect(findObligationByDateRange(quarters, "not-a-date", "2026-04-30")).toBeNull();
      expect(findObligationByDateRange([{ periodKey: "26A1" }], "2026-02-01", "2026-04-30")).toBeNull();
    });
  });

  describe("obligationLookupWindow", () => {
    test("pads the window either side of the requested period", () => {
      const window = obligationLookupWindow("2026-02-01", "2026-04-30", new Date("2026-05-11T00:00:00Z"));
      expect(window).toEqual({ from: "2026-01-25", to: "2026-05-07" });
    });

    test("does not push the end of the window past today for a period that has closed", () => {
      const window = obligationLookupWindow("2026-02-01", "2026-04-30", new Date("2026-05-02T00:00:00Z"));
      expect(window).toEqual({ from: "2026-01-25", to: "2026-05-02" });
    });

    test("keeps a period that has not closed yet inside the window", () => {
      const window = obligationLookupWindow("2026-05-01", "2026-07-31", new Date("2026-07-15T00:00:00Z"));
      expect(window).toEqual({ from: "2026-04-24", to: "2026-08-07" });
    });

    test("passes through dates it cannot read", () => {
      expect(obligationLookupWindow("not-a-date", "2026-04-30")).toEqual({ from: "not-a-date", to: "2026-04-30" });
    });

    test("keeps a period longer than a year inside HMRC's range limit, ending at the period's end", () => {
      const window = obligationLookupWindow("2023-05-10", "2025-08-31", new Date("2026-12-06T02:15:00Z"));
      expect(daysInRange(window.from, window.to)).toBeLessThanOrEqual(HMRC_OBLIGATION_RANGE_MAX_DAYS);
      expect(window.from <= "2025-08-31" && window.to >= "2025-08-31").toBe(true);
      expect(window).toEqual({ from: "2024-09-07", to: "2025-09-07" });
    });

    test("leaves a window of exactly HMRC's limit as it is", () => {
      const window = obligationLookupWindow("2024-01-08", "2024-12-24", new Date("2026-12-06T00:00:00Z"));
      expect(window).toEqual({ from: "2024-01-01", to: "2024-12-31" });
      expect(daysInRange(window.from, window.to)).toBe(HMRC_OBLIGATION_RANGE_MAX_DAYS);
    });
  });

  describe("syntheticPeriodKeys", () => {
    const sandboxObligations = [
      { periodKey: "18A1", start: "2017-01-01", end: "2017-03-31", status: "F" },
      { periodKey: "18A2", start: "2017-04-01", end: "2017-06-30", status: "O" },
    ];

    test("leads with the requested year in front of the open obligation's key", () => {
      expect(syntheticPeriodKeys(sandboxObligations, "2017-01-01")).toEqual(["17A2", "A171", "17A1"]);
    });

    test("keeps every open obligation, in the order HMRC listed them", () => {
      const twoOpen = [
        { periodKey: "18A2", status: "O" },
        { periodKey: "18A3", status: "O" },
      ];
      expect(syntheticPeriodKeys(twoOpen, "2026-04-01")).toEqual(["26A2", "26A3", "A262"]);
    });

    test("leads with the requested quarter when nothing is open", () => {
      expect(syntheticPeriodKeys([{ periodKey: "18A1", status: "F" }], "2026-11-01")).toEqual(["A264", "26A1"]);
      expect(syntheticPeriodKeys([], "2026-01-31")).toEqual(["A261"]);
    });

    test("returns no keys at all for a date it cannot read", () => {
      expect(syntheticPeriodKeys(sandboxObligations, "not-a-date")).toEqual([]);
      expect(syntheticPeriodKeys(sandboxObligations, undefined)).toEqual([]);
    });

    test("skips an obligation with no period key and repeats none", () => {
      const messy = [{ status: "O" }, { periodKey: "18A2", status: "O" }, { periodKey: "19A2", status: "F" }];
      expect(syntheticPeriodKeys(messy, "2017-01-01")).toEqual(["17A2", "A171"]);
    });
  });

  describe("describeObligationPeriod", () => {
    test("reads back the period the way a customer entered it", () => {
      expect(describeObligationPeriod({ start: "2026-02-01", end: "2026-04-30" })).toBe("1 Feb 2026 to 30 Apr 2026");
    });
  });
});
