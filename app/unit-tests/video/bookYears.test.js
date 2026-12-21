// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/video/bookYears.test.js

import { describe, expect, test } from "vitest";
import { shiftBookYears, shiftDateText } from "../../../scripts/lib/video/bookYears.js";

describe("a DIYA-GL book written again for a later year", () => {
  test("moves dates and year-months from the book's first year onward", () => {
    expect(shiftDateText("2025-04-28", 1, 2025)).toBe("2026-04-28");
    expect(shiftDateText("PAY-EMP002-2026-03", 1, 2025)).toBe("PAY-EMP002-2027-03");
    expect(shiftDateText("Construction Industry Scheme deductions for 2025-11", 1, 2025)).toBe(
      "Construction Industry Scheme deductions for 2026-11",
    );
  });

  test("keeps a date before the book's year, such as a VAT registration date", () => {
    expect(shiftDateText("2023-03-15", 1, 2025)).toBe("2023-03-15");
  });

  test("leaves text with no date as it is", () => {
    expect(shiftDateText("Building work", 1, 2025)).toBe("Building work");
    expect(shiftDateText("diya-gl/1", 1, 2025)).toBe("diya-gl/1");
  });

  test("refuses a 29 February that the later year does not have", () => {
    expect(() => shiftDateText("2028-02-29", 1, 2025)).toThrow(/2028-02-29 has no day in 2029/);
  });

  test("moves the book's period, its lines' dates and a date the TOML loader read, and keeps the amounts", () => {
    // The TOML loader reads a local date as a Date whose JSON form is the date as written.
    class LocalDate extends Date {
      toJSON() {
        return this.toISOString().slice(0, 10);
      }
    }
    const loaded = {
      book: { documentInfo: { periodCoveredStart: new LocalDate("2025-04-01T00:00:00Z"), periodCoveredEnd: "2026-03-31" } },
      lines: [{ postingDate: "2025-07-15", amount: 1200, taxRate: 0.2, documentReference: "INV-2025-07" }],
    };
    expect(shiftBookYears(loaded, 1)).toEqual({
      book: { documentInfo: { periodCoveredStart: "2026-04-01", periodCoveredEnd: "2027-03-31" } },
      lines: [{ postingDate: "2026-07-15", amount: 1200, taxRate: 0.2, documentReference: "INV-2026-07" }],
    });
  });
});
