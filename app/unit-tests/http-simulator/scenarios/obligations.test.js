// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/http-simulator/scenarios/obligations.test.js

import { describe, test, expect } from "vitest";
import { isValidPeriodKeyFormat, getObligationsForScenario } from "@app/http-simulator/scenarios/obligations.js";

/**
 * Period key validation tests based on HMRC MTD VAT API specification.
 * @see https://developer.service.hmrc.gov.uk/guides/vat-mtd-end-to-end-service-guide/documentation/obligations.html
 *
 * Valid formats:
 * - Alphanumeric (YYXZ): 2-digit year + letter + alphanumeric
 *   - Monthly: 18AD, 18AE, 18AF (letter suffix)
 *   - Quarterly: 18A1, 18A2, 18A3, 18A4 (digit suffix)
 * - Numeric (NNNN): 4 digits (e.g., 0418, 1218)
 * - Special numeric: 0000 (no period) or 9999 (ceased trading)
 * - Hash format (#NNN): # followed by 3 digits (e.g., #001, #012)
 */
describe("http-simulator/scenarios/obligations", () => {
  describe("isValidPeriodKeyFormat", () => {
    // HMRC Alphanumeric format: YYXN (quarterly periods with digit suffix)
    test("accepts HMRC quarterly format - YYXN (e.g., 18A1, 18A2)", () => {
      expect(isValidPeriodKeyFormat("18A1")).toBe(true);
      expect(isValidPeriodKeyFormat("18A2")).toBe(true);
      expect(isValidPeriodKeyFormat("18A3")).toBe(true);
      expect(isValidPeriodKeyFormat("18A4")).toBe(true);
      expect(isValidPeriodKeyFormat("24B1")).toBe(true);
      expect(isValidPeriodKeyFormat("25A1")).toBe(true);
    });

    // HMRC Alphanumeric format: YYXX (monthly periods with letter suffix)
    test("accepts HMRC monthly format - YYXX (e.g., 18AD, 18AE, 18AF)", () => {
      expect(isValidPeriodKeyFormat("18AD")).toBe(true);
      expect(isValidPeriodKeyFormat("18AE")).toBe(true);
      expect(isValidPeriodKeyFormat("18AF")).toBe(true);
      expect(isValidPeriodKeyFormat("17NB")).toBe(true);
      expect(isValidPeriodKeyFormat("24AB")).toBe(true);
    });

    // HMRC Numeric format: NNNN (4 digits)
    test("accepts HMRC numeric format - NNNN (e.g., 0418, 1218)", () => {
      expect(isValidPeriodKeyFormat("0418")).toBe(true);
      expect(isValidPeriodKeyFormat("1218")).toBe(true);
      expect(isValidPeriodKeyFormat("0124")).toBe(true);
      expect(isValidPeriodKeyFormat("1224")).toBe(true);
    });

    // HMRC Special numeric values
    test("accepts HMRC special period keys - 0000 and 9999", () => {
      // 0000 = transactions not belonging to a particular period
      expect(isValidPeriodKeyFormat("0000")).toBe(true);
      // 9999 = period key when a company ceases trading
      expect(isValidPeriodKeyFormat("9999")).toBe(true);
    });

    // Hash format for annual/non-standard periods
    test("accepts HMRC hash format - #NNN (e.g., #001, #012)", () => {
      expect(isValidPeriodKeyFormat("#001")).toBe(true);
      expect(isValidPeriodKeyFormat("#012")).toBe(true);
      expect(isValidPeriodKeyFormat("#999")).toBe(true);
      expect(isValidPeriodKeyFormat("#000")).toBe(true);
    });

    test("accepts lowercase and converts to uppercase", () => {
      expect(isValidPeriodKeyFormat("24a1")).toBe(true);
      expect(isValidPeriodKeyFormat("25b2")).toBe(true);
      expect(isValidPeriodKeyFormat("17nb")).toBe(true);
      expect(isValidPeriodKeyFormat("18ad")).toBe(true);
    });

    test("rejects invalid period key formats", () => {
      expect(isValidPeriodKeyFormat("123")).toBe(false); // too short (3 chars)
      expect(isValidPeriodKeyFormat("12345")).toBe(false); // too long (5 chars)
      expect(isValidPeriodKeyFormat("ABCD")).toBe(false); // all letters (not valid)
      expect(isValidPeriodKeyFormat("2A11")).toBe(false); // wrong alphanumeric format
      expect(isValidPeriodKeyFormat("24A12")).toBe(false); // too long
      expect(isValidPeriodKeyFormat("#AB1")).toBe(false); // letters after # (must be digits)
      expect(isValidPeriodKeyFormat("#01")).toBe(false); // too short after #
      expect(isValidPeriodKeyFormat("#0001")).toBe(false); // too long after #
      expect(isValidPeriodKeyFormat("")).toBe(false); // empty
      expect(isValidPeriodKeyFormat("A123")).toBe(false); // starts with letter, not valid pattern
    });
  });

  describe("getObligationsForScenario", () => {
    test("returns obligations for default scenario (no scenario header)", () => {
      const result = getObligationsForScenario(undefined, "123456789");
      expect(result).toHaveProperty("obligations");
      expect(Array.isArray(result.obligations)).toBe(true);
      expect(result.obligations.length).toBeGreaterThan(0);

      // Check that each obligation has the required fields
      for (const ob of result.obligations) {
        expect(ob).toHaveProperty("periodKey");
        expect(ob).toHaveProperty("start");
        expect(ob).toHaveProperty("end");
        expect(ob).toHaveProperty("due");
        expect(ob).toHaveProperty("status");
        // Period key should be valid HMRC format
        expect(isValidPeriodKeyFormat(ob.periodKey)).toBe(true);
      }
    });

    test("returns obligations for QUARTERLY_NONE_MET scenario", () => {
      const result = getObligationsForScenario("QUARTERLY_NONE_MET", "123456789");
      expect(result).toHaveProperty("obligations");
      expect(result.obligations).toHaveLength(4);

      // All should be open
      for (const ob of result.obligations) {
        expect(ob.status).toBe("O");
        expect(isValidPeriodKeyFormat(ob.periodKey)).toBe(true);
      }
    });

    test("returns error for NOT_FOUND scenario", () => {
      const result = getObligationsForScenario("NOT_FOUND", "123456789");
      expect(result).toHaveProperty("status", 404);
      expect(result).toHaveProperty("body");
      expect(result.body.code).toBe("NOT_FOUND");
    });

    test("returns error for INSOLVENT_TRADER scenario", () => {
      const result = getObligationsForScenario("INSOLVENT_TRADER", "123456789");
      expect(result).toHaveProperty("status", 403);
      expect(result).toHaveProperty("body");
      expect(result.body.code).toBe("RULE_INSOLVENT_TRADER");
    });

    test("returns error for VRN_INVALID scenario", () => {
      const result = getObligationsForScenario("VRN_INVALID", "123456789");
      expect(result).toHaveProperty("status", 400);
      expect(result).toHaveProperty("body");
      expect(result.body.code).toBe("VRN_INVALID");
    });

    test("returns delay for slow scenario", () => {
      const result = getObligationsForScenario("SUBMIT_HMRC_API_HTTP_SLOW_10S", "123456789");
      expect(result).toHaveProperty("delayMs", 10000);
      expect(result).toHaveProperty("obligations");
      expect(Array.isArray(result.obligations)).toBe(true);
    });

    test("handles case-insensitive scenario names", () => {
      const result1 = getObligationsForScenario("quarterly_none_met", "123456789");
      const result2 = getObligationsForScenario("QUARTERLY_NONE_MET", "123456789");

      expect(result1).toHaveProperty("obligations");
      expect(result2).toHaveProperty("obligations");
      expect(result1.obligations.length).toBe(result2.obligations.length);
    });

    test("returns default obligations for unknown scenario", () => {
      const result = getObligationsForScenario("UNKNOWN_SCENARIO_XYZ", "123456789");
      expect(result).toHaveProperty("obligations");
      expect(Array.isArray(result.obligations)).toBe(true);
      expect(result.obligations.length).toBeGreaterThan(0);
    });

    test("gives each VAT registration number random period keys", () => {
      const periodKeys = new Set();
      for (let i = 0; i < 10; i++) {
        const result = getObligationsForScenario(undefined, `10000000${i}`);
        periodKeys.add(result.obligations[0].periodKey);
      }
      // Should have at least some variation (statistically almost certain with 10 numbers)
      expect(periodKeys.size).toBeGreaterThan(1);
    });

    test("keeps a VAT registration number's period keys from one listing to the next", () => {
      const first = getObligationsForScenario(undefined, "223456789").obligations.map((ob) => ob.periodKey);
      const second = getObligationsForScenario(undefined, "223456789").obligations.map((ob) => ob.periodKey);
      expect(second).toEqual(first);
      const quarterly = getObligationsForScenario("QUARTERLY_ONE_MET", "223456789").obligations.map((ob) => ob.periodKey);
      expect(getObligationsForScenario("QUARTERLY_ONE_MET", "223456789").obligations.map((ob) => ob.periodKey)).toEqual(quarterly);
    });
  });

  describe("QUARTERLY_2025_Q4_OPEN", () => {
    test("holds October to December 2025 open after a filed quarter", () => {
      const { obligations } = getObligationsForScenario("QUARTERLY_2025_Q4_OPEN", "323456789");
      expect(obligations.map(({ start, end, status }) => ({ start, end, status }))).toEqual([
        { start: "2025-07-01", end: "2025-09-30", status: "F" },
        { start: "2025-10-01", end: "2025-12-31", status: "O" },
      ]);
    });
  });

  describe("QUARTERLY_2026_Q3_OPEN", () => {
    test("holds July to September 2026 open after a filed quarter, with its own period keys", () => {
      const { obligations } = getObligationsForScenario("QUARTERLY_2026_Q3_OPEN", "323456789");
      expect(obligations.map(({ start, end, status }) => ({ start, end, status }))).toEqual([
        { start: "2026-04-01", end: "2026-06-30", status: "F" },
        { start: "2026-07-01", end: "2026-09-30", status: "O" },
      ]);
      expect(obligations.every((obligation) => isValidPeriodKeyFormat(obligation.periodKey))).toBe(true);
      expect(new Set(obligations.map((obligation) => obligation.periodKey)).size).toBe(2);
    });

    test("keeps the open quarter's period key for the VAT registration number", () => {
      const first = getObligationsForScenario("QUARTERLY_2026_Q3_OPEN", "323456789").obligations[1].periodKey;
      expect(getObligationsForScenario("quarterly_2026_q3_open", "323456789").obligations[1].periodKey).toBe(first);
    });

    test("leaves the default obligations as they are", () => {
      const { obligations } = getObligationsForScenario(undefined, "323456789");
      expect(obligations.map(({ start, status }) => [start, status])).toEqual([
        ["2017-01-01", "F"],
        ["2017-04-01", "O"],
      ]);
    });
  });
});
