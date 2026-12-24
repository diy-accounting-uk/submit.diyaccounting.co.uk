// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/company-size.test.js

import { describe, expect, test } from "vitest";
import { companySize, sizeOfBookCompany, sizeOfSmallAccounts } from "../public/lib/company-size.js";

const NEW = { periodStart: "2025-04-06", periodEnd: "2026-04-05" };
const EARLIER = { periodStart: "2025-04-05", periodEnd: "2026-04-04" };
const sizeFor = (period, thisYear, lastYear) => companySize({ ...period, thisYear, lastYear });

// Each limit is tried with one other measure met and the third one not, so that it alone decides.
describe.each([
  ["micro", "small", NEW, { turnover: 1_000_000, balanceSheetTotal: 500_000, employees: 10 }],
  ["micro", "small", EARLIER, { turnover: 632_000, balanceSheetTotal: 316_000, employees: 10 }],
  ["small", "larger", NEW, { turnover: 15_000_000, balanceSheetTotal: 7_500_000, employees: 50 }],
  ["small", "larger", EARLIER, { turnover: 10_200_000, balanceSheetTotal: 5_100_000, employees: 50 }],
])("the limits of a %s company, over which it is %s, for a year from %o", (within, over, period, limits) => {
  test.each([
    ["turnover", "balanceSheetTotal", "employees"],
    ["balanceSheetTotal", "employees", "turnover"],
    ["employees", "turnover", "balanceSheetTotal"],
  ])("%s decides when %s is within and %s is over", (deciding, met, unmet) => {
    const year = { ...limits, [unmet]: limits[unmet] * 100 };
    expect(sizeFor(period, { ...year, [deciding]: limits[deciding], [met]: limits[met] })).toBe(within);
    expect(sizeFor(period, { ...year, [deciding]: limits[deciding] + 1, [met]: limits[met] })).toBe(over);
  });
});

describe("the size of a company", () => {
  test("follows the length of the period in the turnover limit and in no other", () => {
    const halfYear = { periodStart: "2026-01-01", periodEnd: "2026-07-01" };
    const year = { turnover: 0, balanceSheetTotal: 500_000, employees: 11 };
    const limit = (1_000_000 * 182) / 365;
    expect(sizeFor(halfYear, { ...year, turnover: Math.floor(limit) })).toBe("micro");
    expect(sizeFor(halfYear, { ...year, turnover: Math.ceil(limit) })).toBe("small");
    const longPeriod = { periodStart: "2026-01-01", periodEnd: "2027-06-30" };
    expect(sizeFor(longPeriod, { ...year, turnover: 1_490_000 })).toBe("micro");
  });

  test("is the same for twelve months with a leap day", () => {
    const year = { turnover: 1_000_000, balanceSheetTotal: 500_000, employees: 11 };
    expect(sizeFor({ periodStart: "2027-07-01", periodEnd: "2028-06-30" }, year)).toBe("micro");
  });

  const TINY = { turnover: 1, balanceSheetTotal: 1, employees: 1 };
  const HUGE = { turnover: 20_000_000, balanceSheetTotal: 9_000_000, employees: 90 };

  test("a company in its first year over the small limits is still small, and in its second it is not", () => {
    expect(sizeFor(NEW, HUGE, TINY)).toBe("small");
    expect(sizeFor(NEW, HUGE, HUGE)).toBe("larger");
    expect(sizeFor(NEW, HUGE)).toBe("larger");
    expect(sizeFor(NEW, HUGE, { balanceSheetTotal: 1 })).toBe("larger");
  });

  test("a company that was over the micro limits last year takes the small company form", () => {
    expect(sizeFor(NEW, TINY, { turnover: 2_000_000, balanceSheetTotal: 600_000 })).toBe("small");
    expect(sizeFor(NEW, TINY, { balanceSheetTotal: 600_000 })).toBe("micro");
  });

  test("small company accounts, which give no total, are a larger company's only when both other measures are over", () => {
    const accounts = (turnover, employees) => ({
      ...NEW,
      profitAndLoss: { currentYear: { turnover } },
      averageNumberOfEmployees: employees,
    });
    expect(sizeOfSmallAccounts(accounts(15_000_001, 51))).toBe("larger");
    expect(sizeOfSmallAccounts(accounts(15_000_001, 50))).toBe("small");
    expect(sizeOfSmallAccounts(accounts(15_000_000, 51))).toBe("small");
  });

  test("a book's balance sheet total holds every asset heading of both years", () => {
    const book = (currentYear, priorYear, extra = {}) =>
      sizeOfBookCompany({
        ...NEW,
        averageNumberOfEmployees: 11,
        profitAndLoss: { turnover: 1 },
        balanceSheet: { currentYear, priorYear },
        ...extra,
      });
    const atLimit = { fixedAssets: 100_000, currentAssets: 300_000, prepaymentsAccruedIncome: 60_000, calledUpShareCapitalNotPaid: 40_000 };
    expect(book(atLimit, {})).toBe("micro");
    for (const heading of Object.keys(atLimit)) expect(book({ ...atLimit, [heading]: atLimit[heading] + 1 }, {}), heading).toBe("small");
    const lastYearOver = { priorAverageNumberOfEmployees: 11 };
    expect(book(atLimit, atLimit, lastYearOver)).toBe("micro");
    expect(book(atLimit, { ...atLimit, prepaymentsAccruedIncome: 60_001 }, lastYearOver)).toBe("small");
  });
});
