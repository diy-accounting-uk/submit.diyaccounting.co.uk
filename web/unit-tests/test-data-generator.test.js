// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// test-data-generator.test.js
// Unit tests for test data generation functions

import { describe, test, expect, beforeEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { longCodeOf } from "@diy-accounting-uk/diya-gl/dist/app/lib/account-codes.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";

// Load the test data generator script
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testDataGeneratorPath = path.join(__dirname, "../public/lib/test-data-generator.js");
const testDataGeneratorContent = fs.readFileSync(testDataGeneratorPath, "utf-8");

describe("test-data-generator", () => {
  let testDataGenerator;

  // Helper to create testDataGenerator with a custom document
  const createTestDataGenerator = (customDocument = {}) => {
    const context = {
      window: {},
      document: customDocument,
      console: { log: vi.fn() },
    };

    // Execute the script in our context (it assigns to window.testDataGenerator)
    const scriptFn = new Function("window", "document", "console", testDataGeneratorContent);
    scriptFn(context.window, context.document, context.console);

    return context.window.testDataGenerator;
  };

  beforeEach(() => {
    // For generation functions that don't need document
    testDataGenerator = createTestDataGenerator();
  });

  describe("generateTestVrn", () => {
    test("returns the standard placeholder VAT registration number", () => {
      const vrn = testDataGenerator.generateTestVrn();
      expect(vrn).toBe("983238295");
    });

    test("returns a 9-digit string", () => {
      const vrn = testDataGenerator.generateTestVrn();
      expect(vrn).toHaveLength(9);
      expect(/^\d{9}$/.test(vrn)).toBe(true);
    });

    test("returns consistent value on multiple calls", () => {
      const vrn1 = testDataGenerator.generateTestVrn();
      const vrn2 = testDataGenerator.generateTestVrn();
      expect(vrn1).toBe(vrn2);
    });
  });

  describe("generateTestPeriodKey", () => {
    test("generates period key in YYXZ format", () => {
      const periodKey = testDataGenerator.generateTestPeriodKey();
      // Format: 2-digit year + letter + alphanumeric (e.g., 24A1, 17NB)
      expect(/^\d{2}[A-Z][A-Z0-9]$/.test(periodKey)).toBe(true);
    });

    test("generates year 24 or 25", () => {
      // Run multiple times to test randomness
      const years = new Set();
      for (let i = 0; i < 50; i++) {
        const periodKey = testDataGenerator.generateTestPeriodKey();
        const year = periodKey.substring(0, 2);
        years.add(year);
      }
      // Should only generate years 24 or 25
      expect(years.size).toBeGreaterThan(0);
      for (const year of years) {
        expect(["24", "25"]).toContain(year);
      }
    });

    test("generates different period keys on multiple calls", () => {
      const periodKeys = new Set();
      for (let i = 0; i < 10; i++) {
        periodKeys.add(testDataGenerator.generateTestPeriodKey());
      }
      // Should generate at least some different values
      expect(periodKeys.size).toBeGreaterThan(1);
    });

    test("generates valid letter A-Z", () => {
      for (let i = 0; i < 10; i++) {
        const periodKey = testDataGenerator.generateTestPeriodKey();
        const letter = periodKey.charAt(2);
        expect(/[A-Z]/.test(letter)).toBe(true);
      }
    });

    test("generates valid last character (digit 0-9 or letter A-Z)", () => {
      for (let i = 0; i < 10; i++) {
        const periodKey = testDataGenerator.generateTestPeriodKey();
        const lastChar = periodKey.charAt(3);
        // Last character can be digit (0-9) or letter (A-Z)
        expect(/[0-9A-Z]/.test(lastChar)).toBe(true);
      }
    });
  });

  describe("generateTestVatAmount", () => {
    test("generates amount with two decimal places", () => {
      const amount = testDataGenerator.generateTestVatAmount();
      expect(/^\d+\.\d{2}$/.test(amount)).toBe(true);
    });

    test("generates amount between 100 and 10000", () => {
      for (let i = 0; i < 10; i++) {
        const amount = testDataGenerator.generateTestVatAmount();
        const numAmount = parseFloat(amount);
        expect(numAmount).toBeGreaterThanOrEqual(100);
        expect(numAmount).toBeLessThan(10000);
      }
    });

    test("generates different amounts on multiple calls", () => {
      const amounts = new Set();
      for (let i = 0; i < 10; i++) {
        amounts.add(testDataGenerator.generateTestVatAmount());
      }
      // Should generate at least some different values
      expect(amounts.size).toBeGreaterThan(1);
    });
  });

  describe("generateTestDate", () => {
    test("generates valid ISO date format", () => {
      const date = testDataGenerator.generateTestDate();
      expect(/^\d{4}-\d{2}-\d{2}$/.test(date)).toBe(true);
    });

    test("generates date in current year", () => {
      const date = testDataGenerator.generateTestDate();
      const year = date.substring(0, 4);
      const currentYear = new Date().getFullYear().toString();
      expect(year).toBe(currentYear);
    });

    test("generates valid month (01-12)", () => {
      for (let i = 0; i < 10; i++) {
        const date = testDataGenerator.generateTestDate();
        const month = parseInt(date.substring(5, 7));
        expect(month).toBeGreaterThanOrEqual(1);
        expect(month).toBeLessThanOrEqual(12);
      }
    });

    test("generates valid day (01-28)", () => {
      for (let i = 0; i < 10; i++) {
        const date = testDataGenerator.generateTestDate();
        const day = parseInt(date.substring(8, 10));
        expect(day).toBeGreaterThanOrEqual(1);
        expect(day).toBeLessThanOrEqual(28);
      }
    });

    test("generates parseable date", () => {
      const date = testDataGenerator.generateTestDate();
      const dateObj = new Date(date);
      expect(dateObj.toString()).not.toBe("Invalid Date");
    });
  });

  describe("generateTestDateRange", () => {
    test("returns object with from and to properties", () => {
      const range = testDataGenerator.generateTestDateRange();
      expect(range).toHaveProperty("from");
      expect(range).toHaveProperty("to");
    });

    test("from date is start of current year", () => {
      const range = testDataGenerator.generateTestDateRange();
      const currentYear = new Date().getFullYear();
      expect(range.from).toBe(`${currentYear}-01-01`);
    });

    test("to date is current date", () => {
      const range = testDataGenerator.generateTestDateRange();
      const today = new Date().toISOString().split("T")[0];
      expect(range.to).toBe(today);
    });

    test("from date is before to date", () => {
      const range = testDataGenerator.generateTestDateRange();
      const fromDate = new Date(range.from);
      const toDate = new Date(range.to);
      expect(fromDate.getTime()).toBeLessThanOrEqual(toDate.getTime());
    });
  });

  describe("populateSubmitVatForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      // Create mock input elements
      mockElements = {
        vatNumber: { value: "" },
        periodKey: { value: "" },
        periodStart: { value: "" },
        periodEnd: { value: "" },
      };

      // Create a mock document with getElementById
      const mockDocument = {
        getElementById: vi.fn((id) => {
          if (id === "vatNumber") return mockElements.vatNumber;
          if (id === "periodKey") return mockElements.periodKey;
          if (id === "periodStart") return mockElements.periodStart;
          if (id === "periodEnd") return mockElements.periodEnd;
          return null;
        }),
      };

      // Create testDataGenerator with the mock document
      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates VAT number field", () => {
      localTestDataGenerator.populateSubmitVatForm();
      expect(mockElements.vatNumber.value).toBe("983238295");
    });

    test("populates period key field", () => {
      localTestDataGenerator.populateSubmitVatForm();
      // YYXZ format: last char can be digit or letter
      expect(/^\d{2}[A-Z][A-Z0-9]$/.test(mockElements.periodKey.value)).toBe(true);
    });

    test("sets the period to the last full quarter", () => {
      localTestDataGenerator.populateSubmitVatForm();
      expect(mockElements.periodStart.value).toBe(localTestDataGenerator.lastFullQuarter(new Date()).periodStart);
      expect(mockElements.periodEnd.value).toBe(localTestDataGenerator.lastFullQuarter(new Date()).periodEnd);
    });
  });

  describe("lastFullQuarter", () => {
    test.each([
      ["2026-12-20", "2026-07-01", "2026-09-30"],
      ["2026-10-01", "2026-07-01", "2026-09-30"],
      ["2026-02-14", "2025-10-01", "2025-12-31"],
      ["2026-06-30", "2026-01-01", "2026-03-31"],
    ])("on %s is %s to %s", (today, periodStart, periodEnd) => {
      expect(testDataGenerator.lastFullQuarter(new Date(`${today}T12:00:00Z`))).toEqual({ periodStart, periodEnd });
    });
  });

  describe("generateTestVatBook", () => {
    test("is a sample DIYA-GL book of a VAT-registered sole trader with a sale and a purchase in the period", () => {
      const parsed = JSON.parse(testDataGenerator.generateTestVatBook({ periodStart: "2026-07-01", periodEnd: "2026-09-30" }));
      expect(parsed).toMatchObject({ format: "diya-gl", version: 1, product: "se" });
      expect(parsed.book.documentInfo).toMatchObject({
        "periodCoveredStart": "2025-10-01",
        "periodCoveredEnd": "2026-09-30",
        "diya-gl:formatVersion": "diya-gl/5",
      });
      expect(parsed.book.entityInformation["diya-gl:vatRegistered"]).toBe(true);
      expect(parsed.book["diya-gl:sample"]).toEqual({ scenario: "developer-test-data", asOf: "2026-09-30" });
      expect(parsed.lines.map((line) => [line.sourceJournalID, line.postingDate, line.taxRate])).toEqual([
        ["sales", "2026-07-01", 0.2],
        ["purchases", "2026-07-01", 0.2],
      ]);
      expect(parsed.lines[0].amount).toBeGreaterThan(parsed.lines[1].amount);
    });

    test("names its accounts as the Self Employed chart does, and is read as it is written", async () => {
      const written = testDataGenerator.generateTestVatBook({ periodStart: "2026-07-01", periodEnd: "2026-09-30" });
      const { book, lines } = JSON.parse(written);
      const declared = { sales: Object.keys(book.accounts.sales), purchases: Object.keys(book.accounts.purchases) };
      expect(declared).toEqual({ sales: [longCodeOf("se", "4000")], purchases: [longCodeOf("se", "5000")] });
      expect(lines.map((line) => line.accountMainID)).toEqual([...declared.sales, ...declared.purchases]);
      const read = await readBookSource(new TextEncoder().encode(written), "test.diya-gl.json");
      expect(read.lines).toEqual(lines);
      expect(Object.keys(read.book.accounts.sales)).toEqual(declared.sales);
    });

    test("handles missing elements gracefully", () => {
      // Create a new generator with document that returns null
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateSubmitVatForm()).not.toThrow();
    });
  });

  describe("populateViewVatReturnForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      mockElements = {
        vrn: { value: "" },
        periodStart: { value: "" },
        periodEnd: { value: "" },
      };

      const mockDocument = {
        getElementById: vi.fn((id) => {
          if (id === "vrn") return mockElements.vrn;
          if (id === "periodStart") return mockElements.periodStart;
          if (id === "periodEnd") return mockElements.periodEnd;
          return null;
        }),
      };

      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates VAT registration number field", () => {
      localTestDataGenerator.populateViewVatReturnForm();
      expect(mockElements.vrn.value).toBe("983238295");
    });

    test("populates period start field with ISO date", () => {
      localTestDataGenerator.populateViewVatReturnForm();
      // ISO date format: YYYY-MM-DD (uses Q1 2017 test period: 2017-01-01)
      expect(mockElements.periodStart.value).toBe("2017-01-01");
    });

    test("populates period end field with ISO date", () => {
      localTestDataGenerator.populateViewVatReturnForm();
      // ISO date format: YYYY-MM-DD (uses Q1 2017 test period: 2017-03-31)
      expect(mockElements.periodEnd.value).toBe("2017-03-31");
    });

    test("handles missing elements gracefully", () => {
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateViewVatReturnForm()).not.toThrow();
    });
  });

  describe("populateVatObligationsForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      mockElements = {
        vrn: { value: "" },
        fromDate: { value: "" },
        toDate: { value: "" },
      };

      const mockDocument = {
        getElementById: vi.fn((id) => {
          if (id === "vrn") return mockElements.vrn;
          if (id === "fromDate") return mockElements.fromDate;
          if (id === "toDate") return mockElements.toDate;
          return null;
        }),
      };

      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates VAT registration number field", () => {
      localTestDataGenerator.populateVatObligationsForm();
      expect(mockElements.vrn.value).toBe("983238295");
    });

    test("populates from date field", () => {
      localTestDataGenerator.populateVatObligationsForm();
      const currentYear = new Date().getFullYear();
      expect(mockElements.fromDate.value).toBe(`${currentYear}-01-01`);
    });

    test("populates to date field", () => {
      localTestDataGenerator.populateVatObligationsForm();
      const today = new Date().toISOString().split("T")[0];
      expect(mockElements.toDate.value).toBe(today);
    });

    test("handles missing elements gracefully", () => {
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateVatObligationsForm()).not.toThrow();
    });
  });

  describe("generateTestNino", () => {
    test("returns the standard placeholder National Insurance number", () => {
      const nino = testDataGenerator.generateTestNino();
      expect(nino).toBe("AB123456C");
    });

    test("returns consistent value on multiple calls", () => {
      const nino1 = testDataGenerator.generateTestNino();
      const nino2 = testDataGenerator.generateTestNino();
      expect(nino1).toBe(nino2);
    });
  });

  describe("populateItsaBusinessDetailsForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      mockElements = {
        nino: { value: "" },
      };

      const mockDocument = {
        getElementById: vi.fn((id) => {
          if (id === "nino") return mockElements.nino;
          return null;
        }),
      };

      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates National Insurance number field", () => {
      localTestDataGenerator.populateItsaBusinessDetailsForm();
      expect(mockElements.nino.value).toBe("AB123456C");
    });

    test("handles missing elements gracefully", () => {
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateItsaBusinessDetailsForm()).not.toThrow();
    });
  });

  describe("populateItsaObligationsForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      mockElements = {
        nino: { value: "" },
      };

      const mockDocument = {
        getElementById: vi.fn((id) => {
          if (id === "nino") return mockElements.nino;
          return null;
        }),
      };

      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates National Insurance number field", () => {
      localTestDataGenerator.populateItsaObligationsForm();
      expect(mockElements.nino.value).toBe("AB123456C");
    });

    test("handles missing elements gracefully", () => {
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateItsaObligationsForm()).not.toThrow();
    });
  });

  describe("populateSelfEmploymentPeriodForm", () => {
    let mockElements;
    let localTestDataGenerator;

    beforeEach(() => {
      mockElements = {
        nino: { value: "" },
        businessId: { value: "" },
        periodStartDate: { value: "" },
        periodEndDate: { value: "" },
        turnover: { value: "" },
      };

      const mockDocument = {
        getElementById: vi.fn((id) => mockElements[id] || null),
      };

      localTestDataGenerator = createTestDataGenerator(mockDocument);
    });

    test("populates NINO, business ID and period dates, and leaves the figures to the records", () => {
      localTestDataGenerator.populateSelfEmploymentPeriodForm();
      expect(mockElements.nino.value).toBe("AB123456C");
      expect(mockElements.businessId.value).toBe("XAIS12345678910");
      expect(mockElements.periodStartDate.value).toBe("2024-04-06");
      expect(mockElements.periodEndDate.value).toBe("2024-07-05");
      expect(mockElements.turnover.value).toBe("");
    });

    test("handles missing elements gracefully", () => {
      const nullDocGenerator = createTestDataGenerator({
        getElementById: vi.fn(() => null),
      });
      expect(() => nullDocGenerator.populateSelfEmploymentPeriodForm()).not.toThrow();
    });
  });
});
