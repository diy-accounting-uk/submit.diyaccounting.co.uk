// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/filings.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

const mockGet = vi.fn();
const mockGetAllPages = vi.fn();
vi.mock("@app/services/companiesHouseCache.js", () => ({
  cachedCompaniesHouseGet: (...args) => mockGet(...args),
  cachedCompaniesHouseGetAllPages: (...args) => mockGetAllPages(...args),
}));

const { filingsReport, filingsFromRecord, usualTimeLimit, daysBetween, REPORT_WORDING } =
  await import("@app/lib/companyReports/filings.js");

const PRIVATE = {
  company_number: "04512345",
  type: "ltd",
  date_of_creation: "2020-06-15",
  accounts: { next_accounts: { period_end_on: "2025-03-31", due_on: "2025-12-31", overdue: false } },
  confirmation_statement: { next_made_up_to: "2026-06-14", next_due: "2026-06-28", overdue: true },
};

function accounts(madeUpDate, processedOn, transactionId) {
  return {
    transaction_id: transactionId,
    category: "accounts",
    type: "AA",
    date: processedOn,
    description_values: { made_up_date: madeUpDate },
  };
}

function statement(madeUpDate, processedOn, transactionId) {
  return {
    transaction_id: transactionId,
    category: "confirmation-statement",
    type: "CS01",
    date: processedOn,
    description_values: { made_up_date: madeUpDate },
  };
}

describe("the usual time limit of a filing", () => {
  test("first accounts: 21 months after incorporation", () => {
    expect(
      usualTimeLimit(
        { kind: "accounts", madeUpTo: "2021-06-30" },
        { privateCompany: true, incorporatedOn: "2020-06-15", firstAccounts: true },
      ),
    ).toEqual({ rule: "first-accounts", limitDate: "2022-03-15" });
  });

  test("later accounts: 9 months after the period end", () => {
    expect(
      usualTimeLimit(
        { kind: "accounts", madeUpTo: "2024-03-31" },
        { privateCompany: true, incorporatedOn: "2020-06-15", firstAccounts: false },
      ),
    ).toEqual({ rule: "accounts", limitDate: "2024-12-31" });
  });

  test("a confirmation statement: 14 days after the made-up date", () => {
    expect(
      usualTimeLimit(
        { kind: "confirmation-statement", madeUpTo: "2024-06-14" },
        { privateCompany: true, incorporatedOn: "2020-06-15", firstAccounts: false },
      ),
    ).toEqual({ rule: "confirmation-statement", limitDate: "2024-06-28" });
  });

  test("none for a public company, an annual return or a filing with no made-up date", () => {
    const company = { privateCompany: true, incorporatedOn: "2020-06-15", firstAccounts: false };
    expect(usualTimeLimit({ kind: "accounts", madeUpTo: "2024-03-31" }, { ...company, privateCompany: false })).toBeNull();
    expect(usualTimeLimit({ kind: "annual-return", madeUpTo: "2015-06-15" }, company)).toBeNull();
    expect(usualTimeLimit({ kind: "accounts", madeUpTo: null }, company)).toBeNull();
  });
});

describe("the filing record of a company", () => {
  test("a later accounts row gives its days after the period end and its 9-month limit in days", () => {
    const report = filingsFromRecord(PRIVATE, [accounts("2024-03-31", "2024-12-18", "T2"), accounts("2021-06-30", "2022-03-01", "T1")], {
      historyComplete: true,
    });
    expect(report.rows[0]).toEqual({
      kind: "accounts",
      type: "AA",
      transactionId: "T2",
      madeUpTo: "2024-03-31",
      processedOn: "2024-12-18",
      daysAfterPeriodEnd: 262,
      rule: "accounts",
      limitDate: "2024-12-31",
      limitDays: 275,
    });
  });

  test("the oldest accounts in a whole history are the first accounts, with the 21-month limit", () => {
    const report = filingsFromRecord(PRIVATE, [accounts("2022-06-30", "2023-02-01", "T2"), accounts("2021-06-30", "2022-03-01", "T1")], {
      historyComplete: true,
    });
    expect(report.rows[1]).toMatchObject({ transactionId: "T1", rule: "first-accounts", limitDate: "2022-03-15" });
    expect(report.rows[0]).toMatchObject({ transactionId: "T2", rule: "accounts", limitDate: "2023-03-30" });
  });

  test("a history cut short names no first accounts, since the first may be among the unread", () => {
    const report = filingsFromRecord(PRIVATE, [accounts("2022-06-30", "2023-02-01", "T2")], { historyComplete: false });
    expect(report.rows[0]).toMatchObject({ rule: "accounts" });
  });

  test("a filing processed after its limit carries the days after it, and the count line counts it", () => {
    const report = filingsFromRecord(
      PRIVATE,
      [accounts("2023-03-31", "2024-01-30", "T3"), accounts("2022-03-31", "2022-12-01", "T2"), statement("2024-06-14", "2024-06-20", "C1")],
      { historyComplete: false },
    );
    expect(report.rows[0]).toMatchObject({ daysAfterLimit: 30, daysAfterPeriodEnd: 305 });
    expect(report.rows[1].daysAfterLimit).toBeUndefined();
    expect(report.rows[2]).toMatchObject({ kind: "confirmation-statement", rule: "confirmation-statement", daysAfterPeriodEnd: 6 });
    expect(report.counts).toEqual({
      accounts: 2,
      accountsAfterLimit: 1,
      confirmationStatements: 1,
      confirmationStatementsAfterLimit: 0,
      amendedAccounts: 0,
      annualReturns: 0,
    });
  });

  test("lists a change of accounting reference date beside the next accounts, and never as accounts", () => {
    const report = filingsFromRecord(
      PRIVATE,
      [
        accounts("2024-03-31", "2024-12-18", "T2"),
        { transaction_id: "R1", category: "accounts", type: "AA01", date: "2024-02-01", description_values: { new_date: "2024-03-31" } },
        accounts("2021-06-30", "2022-03-01", "T1"),
      ],
      { historyComplete: true },
    );
    expect(report.referenceDateChanges).toEqual([{ transactionId: "R1", processedOn: "2024-02-01", newDate: "2024-03-31" }]);
    expect(report.rows.map((row) => row.transactionId)).toEqual(["T2", "T1"]);
    expect(report.rows[1]).toMatchObject({ rule: "first-accounts" });
    expect(report.counts).toMatchObject({ accounts: 2, accountsAfterLimit: 0 });
    expect(report.next.accounts).toEqual({ madeUpTo: "2025-03-31", dueOn: "2025-12-31", overdue: false });
    expect(report.next.confirmationStatement).toEqual({ madeUpTo: "2026-06-14", dueOn: "2026-06-28", overdue: true });
  });

  test("amended accounts are listed as an amendment of their period, counted apart and timed against no limit", () => {
    const amended = {
      transaction_id: "M1",
      category: "accounts",
      type: "AAMD",
      date: "2025-06-02",
      description: "accounts-amended-with-accounts-type-micro-entity",
      description_values: { made_up_date: "2024-03-31" },
    };
    const report = filingsFromRecord(
      PRIVATE,
      [amended, accounts("2024-03-31", "2024-12-18", "T2"), accounts("2021-06-30", "2022-03-01", "T1")],
      {
        historyComplete: true,
      },
    );
    expect(report.rows[0]).toEqual({
      kind: "amended-accounts",
      type: "AAMD",
      transactionId: "M1",
      madeUpTo: "2024-03-31",
      processedOn: "2025-06-02",
      daysAfterPeriodEnd: 428,
      rule: null,
    });
    expect(report.rows[2]).toMatchObject({ transactionId: "T1", rule: "first-accounts" });
    expect(report.counts).toMatchObject({ accounts: 2, accountsAfterLimit: 0, amendedAccounts: 1 });
  });

  test("a public company's rows show the days only", () => {
    const report = filingsFromRecord({ ...PRIVATE, type: "plc" }, [accounts("2024-03-31", "2024-09-30", "T1")], { historyComplete: true });
    expect(report.limitsApply).toBe(false);
    expect(report.rows[0]).toEqual({
      kind: "accounts",
      type: "AA",
      transactionId: "T1",
      madeUpTo: "2024-03-31",
      processedOn: "2024-09-30",
      daysAfterPeriodEnd: 183,
      rule: null,
    });
  });

  test("an annual return shows the days only, and the other categories are left out", () => {
    const report = filingsFromRecord(
      PRIVATE,
      [
        {
          transaction_id: "A1",
          category: "annual-return",
          type: "AR01",
          date: "2015-07-01",
          description_values: { made_up_date: "2015-06-15" },
        },
        { transaction_id: "O1", category: "officers", type: "AP01", date: "2015-07-01" },
      ],
      { historyComplete: true },
    );
    expect(report.rows).toEqual([
      {
        kind: "annual-return",
        type: "AR01",
        transactionId: "A1",
        madeUpTo: "2015-06-15",
        processedOn: "2015-07-01",
        daysAfterPeriodEnd: 16,
        rule: null,
      },
    ]);
    expect(report.counts.annualReturns).toBe(1);
  });

  test("a company with no filings has no rows and zero counts", () => {
    const report = filingsFromRecord(PRIVATE, [], { historyComplete: true });
    expect(report.rows).toEqual([]);
    expect(report.counts).toEqual({
      accounts: 0,
      accountsAfterLimit: 0,
      confirmationStatements: 0,
      confirmationStatementsAfterLimit: 0,
      amendedAccounts: 0,
      annualReturns: 0,
    });
    expect(report.referenceDateChanges).toEqual([]);
  });

  test("counts days across a leap year", () => {
    expect(daysBetween("2024-02-28", "2024-03-01")).toBe(2);
    expect(daysBetween("2024-03-01", "2024-02-28")).toBe(-2);
  });

  test("returns data only, so its text is the page's", () => {
    expect(REPORT_WORDING).toEqual([]);
  });
});

describe("the report read through the cache", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockGetAllPages.mockReset();
  });

  test("reads the profile and every page of the filing history with no category, and gives the earlier read time", async () => {
    mockGet.mockResolvedValue({ ok: true, data: PRIVATE, readAt: "2026-11-22T14:05:00.000Z", fromCache: true });
    mockGetAllPages.mockResolvedValue({
      ok: true,
      data: { items: [accounts("2024-03-31", "2024-12-18", "T2")], totalCount: 1, truncated: false },
      readAt: "2026-11-22T14:00:00.000Z",
    });

    const report = await filingsReport("04512345");

    expect(mockGet).toHaveBeenCalledWith("04512345", "/company/04512345", {}, { kind: "profile" });
    expect(mockGetAllPages).toHaveBeenCalledWith("04512345", "/company/04512345/filing-history", {}, { kind: "filingHistory" });
    expect(report.readAt).toBe("2026-11-22T14:00:00.000Z");
    expect(report.rows).toHaveLength(1);
    expect(report.partial).toBeUndefined();
    expect(report.callLimitReached).toBeUndefined();
  });

  test("a filing history cut short by the stop after a 429 keeps the items read and says it is partial", async () => {
    mockGet.mockResolvedValue({ ok: true, data: PRIVATE, readAt: "2026-11-22T14:05:00.000Z" });
    mockGetAllPages.mockResolvedValue({
      ok: false,
      status: 429,
      retryAfterSeconds: 120,
      partialItems: [accounts("2024-03-31", "2024-12-18", "T2")],
    });

    const report = await filingsReport("04512345");

    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 120 });
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].rule).toBe("accounts");
  });

  test("a profile past the report's call limit says so, and the rows show the days only", async () => {
    mockGet.mockResolvedValue({ ok: false, status: 429, callLimitReached: true });
    mockGetAllPages.mockResolvedValue({
      ok: true,
      data: { items: [accounts("2024-03-31", "2024-12-18", "T2")], truncated: false },
      readAt: "2026-11-22T14:00:00.000Z",
    });

    const report = await filingsReport("04512345");

    expect(report.callLimitReached).toBe(true);
    expect(report.limitsApply).toBe(false);
    expect(report.next).toEqual({ accounts: null, confirmationStatement: null });
  });

  test("gives no read time when neither read answered, so the page does not claim a read", async () => {
    mockGet.mockResolvedValue({ ok: false, status: 429, retryAfterSeconds: 60 });
    mockGetAllPages.mockResolvedValue({ ok: false, status: 429, retryAfterSeconds: 60, partialItems: [] });

    const report = await filingsReport("04512345");

    expect(report.readAt).toBeUndefined();
    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 60, rows: [] });
  });

  test("says the register has no such company, and reads no filing history for it", async () => {
    mockGet.mockResolvedValue({ ok: false, status: 404, readAt: "2026-11-22T14:05:00.000Z" });

    const report = await filingsReport("04512345");

    expect(report).toEqual({ notFound: true, readAt: "2026-11-22T14:05:00.000Z" });
    expect(mockGetAllPages).not.toHaveBeenCalled();
  });
});
