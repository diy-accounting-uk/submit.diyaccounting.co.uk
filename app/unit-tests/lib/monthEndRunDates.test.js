// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, test } from "vitest";

import { monthCheckedOn, nextMonthEndRunOn } from "@app/lib/monthEndRunDates.js";

describe("lib/monthEndRunDates", () => {
  test("the next run day is the fifth of this month before it, else the fifth of next month", () => {
    expect(nextMonthEndRunOn("2026-12-01")).toBe("2026-12-05");
    expect(nextMonthEndRunOn("2026-12-05")).toBe("2027-01-05");
    expect(nextMonthEndRunOn("2026-12-09")).toBe("2027-01-05");
    expect(nextMonthEndRunOn("2027-01-31")).toBe("2027-02-05");
  });

  test("a run checks the month before its day", () => {
    expect(monthCheckedOn("2026-12-05")).toBe("2026-11");
    expect(monthCheckedOn("2027-01-05")).toBe("2026-12");
  });
});
