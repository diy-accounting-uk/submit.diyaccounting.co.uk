// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/workingDays.test.js

import { describe, test, expect } from "vitest";
import { addWorkingDays, isWorkingDay } from "@app/lib/workingDays.js";

const after = (from, days) => addWorkingDays(new Date(from), days).toISOString();

describe("lib/workingDays", () => {
  // gov.uk/bank-holidays, England and Wales.
  test.each([
    ["2026", ["01-01", "04-03", "04-06", "05-04", "05-25", "08-31", "12-25", "12-28"]],
    ["2027", ["01-01", "03-26", "03-29", "05-03", "05-31", "08-30", "12-27", "12-28"]],
    ["2028", ["01-03", "04-14", "04-17", "05-01", "05-29", "08-28", "12-25", "12-26"]],
  ])("the bank holidays of %s are the weekdays that are not working days", (year, expected) => {
    const found = [];
    for (let day = new Date(`${year}-01-01T12:00:00Z`); day.getUTCFullYear() === Number(year); day = new Date(day.getTime() + 86400000)) {
      const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
      if (!weekend && !isWorkingDay(day)) found.push(day.toISOString().slice(5, 10));
    }
    expect(found).toEqual(expected);
  });

  test("a working day later is the same time on the next working day", () => {
    expect(after("2026-06-03T09:30:00.000Z", 1)).toBe("2026-06-04T09:30:00.000Z");
    expect(after("2026-06-05T16:00:00.000Z", 1)).toBe("2026-06-08T16:00:00.000Z");
    expect(after("2026-12-24T10:00:00.000Z", 1)).toBe("2026-12-29T10:00:00.000Z");
  });

  test("a start on a weekend counts from the start of the next working day", () => {
    expect(after("2026-06-06T10:00:00.000Z", 1)).toBe("2026-06-09T00:00:00.000Z");
  });
});
