// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-whole-return.test.js
// The boxes of a return whose lines are in two files: the pounds of boxes 6 to 9 are of the whole, not of each file.

import { beforeAll, describe, expect, test } from "vitest";
import { wholeReturn } from "../public/lib/vat-whole-return.js";

const PERIOD = { periodStart: "2026-02-01", periodEnd: "2026-04-30" };
const APRIL = [{ from: "2026-04-01", to: "2026-04-30", lines: 0 }];
const TO_MARCH = [{ from: "2026-02-01", to: "2026-03-31", lines: 0 }];
const page = { refusal: (text) => new Error(text) };

beforeAll(() => {
  globalThis.longDate = { dayText: (isoDate) => isoDate };
});

// What the engine answers for one file: its boxes 6 to 9 rounded in hmrc, and exact in hmrcExact.
function returnOf(notCovered, { sales, purchases = 0, box1 = 0 }) {
  const exact = {
    totalValueSalesExVAT: sales,
    totalValuePurchasesExVAT: purchases,
    totalValueGoodsSuppliedExVAT: 0,
    totalAcquisitionsExVAT: 0,
  };
  const rounded = Object.fromEntries(
    Object.entries(exact).map(([field, value]) => [field, value < 0 ? -Math.round(-value) : Math.round(value)]),
  );
  return {
    hmrc: { vatDueSales: box1, vatDueAcquisitions: 0, vatReclaimedCurrPeriod: 0, ...rounded },
    hmrcExact: exact,
    ...PERIOD,
    notCovered,
    sideUnclear: [],
    sideUnclearCount: 0,
    leftOut: [],
    leftOutCount: 0,
    scheme: "standard",
    isNil: false,
  };
}

const both = (first, second) =>
  wholeReturn(first, { ...PERIOD, other: { fileName: "new.zip", fileSha256: "a".repeat(64), derived: second } }, "old.zip", page).hmrc;

describe("a VAT return from two files", () => {
  test.each([
    ["two parts under a half pound that make a whole one", 1000.4, 500.4, 1501],
    ["two parts over a half pound that make one", 1000.6, 500.6, 1501],
    ["a half pound", 1000.1, 500.4, 1501],
    ["a half pound of refunds", -10.25, -10.25, -21],
    ["parts that cancel out", 10.4, -10.4, 0],
  ])("rounds boxes 6 and 7 once, on the sum: %s", (_kind, first, second, whole) => {
    const hmrc = both(returnOf(APRIL, { sales: first, purchases: first }), returnOf(TO_MARCH, { sales: second, purchases: second }));
    expect(hmrc.totalValueSalesExVAT).toBe(whole);
    expect(hmrc.totalValuePurchasesExVAT).toBe(whole);
  });

  test("keeps box 1 to the penny", () => {
    expect(both(returnOf(APRIL, { sales: 1, box1: 0.1 }), returnOf(TO_MARCH, { sales: 1, box1: 0.2 })).vatDueSales).toBe(0.3);
  });

  test.each(["first", "second"])("adds no rounded figures when the %s file gives no exact ones", (which) => {
    const files = { first: returnOf(APRIL, { sales: 1000.4 }), second: returnOf(TO_MARCH, { sales: 500.4 }) };
    delete files[which].hmrcExact;
    expect(() => both(files.first, files.second)).toThrow("no exact figure for totalValueSalesExVAT");
  });
});
