// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/approvalDateCheck.test.js

import { describe, test, expect } from "vitest";
import fs from "node:fs";
import {
  APPROVAL_DATE_AFTER_TODAY_MESSAGE,
  APPROVED_BEFORE_PERIOD_END_MESSAGE,
  PERIOD_END_AFTER_TODAY_MESSAGE,
  approvalDateAfterTodayMessage,
  approvedBeforePeriodEndMessage,
  isApprovedAfterToday,
  isApprovedBeforePeriodEnd,
  isPeriodEndAfterToday,
  periodEndAfterTodayMessage,
  todayInLondon,
} from "../public/lib/approval-date-check.js";

describe("an approval date after today", () => {
  test("today is the UK date: late on a summer evening in UTC it is already tomorrow in London", () => {
    expect(todayInLondon(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
    expect(todayInLondon(new Date("2026-12-01T23:30:00Z"))).toBe("2026-12-01");
  });

  test("a date after today is refused and today is not", () => {
    const now = new Date("2026-11-22T12:00:00Z");
    expect(isApprovedAfterToday("2026-11-23", now)).toBe(true);
    expect(isApprovedAfterToday("2026-11-22", now)).toBe(false);
    expect(isApprovedAfterToday("2026-01-15", now)).toBe(false);
  });

  test("the message names the date", () => {
    expect(approvalDateAfterTodayMessage("2026-11-23")).toBe(
      "The date approved, 2026-11-23, is after today. Enter the date the directors approved the accounts.",
    );
  });

  test("the forms show the route's words", () => {
    const shared = fs.readFileSync("web/public/lib/approval-date-check.js", "utf8");
    expect(shared).toContain(`"ch.micro.approved-after-today",\n    ${JSON.stringify(APPROVAL_DATE_AFTER_TODAY_MESSAGE)}`);
    for (const form of ["fileMicroEntityAccounts", "fileSmallCompanyAccounts"]) {
      const page = fs.readFileSync(`web/public/companies-house/${form}.page.js`, "utf8");
      expect(page).toContain("showAccountsDateProblems(");
    }
  });
});

describe("a period that has not ended, and an approval before it ends", () => {
  test("a period end after today in the UK is refused, and today is not", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    expect(isPeriodEndAfterToday("2027-03-31", now)).toBe(true);
    expect(isPeriodEndAfterToday("2026-12-10", now)).toBe(true);
    expect(isPeriodEndAfterToday("2026-12-09", now)).toBe(false);
    expect(isPeriodEndAfterToday("2026-03-31", now)).toBe(false);
  });

  test("an approval before the period end is refused, and one on or after it is not", () => {
    expect(isApprovedBeforePeriodEnd("2026-03-30", "2026-03-31")).toBe(true);
    expect(isApprovedBeforePeriodEnd("2026-03-31", "2026-03-31")).toBe(false);
    expect(isApprovedBeforePeriodEnd("2026-04-15", "2026-03-31")).toBe(false);
  });

  test("the messages name the dates", () => {
    expect(periodEndAfterTodayMessage("2027-03-31")).toBe(
      "The period ends on 2027-03-31, after today. Companies House takes accounts only for a period that has ended, so file them after that date.",
    );
    expect(approvedBeforePeriodEndMessage("2026-12-09", "2027-03-31")).toBe(
      "The date approved, 2026-12-09, is before the period ends on 2027-03-31. The directors approve the accounts after the period ends.",
    );
  });

  test("the forms show the route's words", () => {
    const shared = fs.readFileSync("web/public/lib/approval-date-check.js", "utf8");
    expect(shared).toContain(`"ch.accounts.period-end-after-today",\n      ${JSON.stringify(PERIOD_END_AFTER_TODAY_MESSAGE)}`);
    expect(shared).toContain(`"ch.accounts.approved-before-period-end",\n      ${JSON.stringify(APPROVED_BEFORE_PERIOD_END_MESSAGE)}`);
  });
});
