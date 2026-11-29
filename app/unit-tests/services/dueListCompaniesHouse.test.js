// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/dueListCompaniesHouse.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

const mockPutRows = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", () => ({ putRows: (...args) => mockPutRows(...args) }));
const mockStopSecondsLeft = vi.fn();
const mockStop = vi.fn();
vi.mock("@app/services/companiesHouseLookupLimit.js", () => ({
  companiesHouseStopSecondsLeft: (...args) => mockStopSecondsLeft(...args),
  stopCompaniesHouseLookups: (...args) => mockStop(...args),
}));

const {
  companyRowsFromProfile,
  profileRowsOf,
  soleTraderRows,
  taxYearOf,
  nextTaxYearStart,
  writeCompanyRows,
  writeSoleTraderRows,
  readAndWriteCompanyRows,
} = await import("@app/services/dueListCompaniesHouse.js");

const READ_AT = "2026-11-29T10:00:00.000Z";
const byType = (rows, type) => rows.filter((row) => row.type === type);

const firstYearCompany = {
  accountsNextDue: "2027-08-14",
  accountsNextPeriodStart: "2025-11-14",
  accountsNextPeriodEnd: "2026-11-30",
  confirmationStatementNextDue: "2026-11-27",
  confirmationStatementNextMadeUpTo: "2026-11-13",
};

describe("a company's rows from its profile", () => {
  test("a first-year company has its accounts, confirmation statement, return and payment rows", () => {
    const rows = companyRowsFromProfile("acme", firstYearCompany, READ_AT, "2026-11-29");
    expect(byType(rows, "accounts")).toEqual([
      {
        businessId: "acme",
        type: "accounts",
        filterType: "accounts",
        kind: "filing",
        periodStart: "2025-11-14",
        periodEnd: "2026-11-30",
        dueDate: "2027-08-14",
        source: "companies-house",
        readAt: READ_AT,
      },
    ]);
    expect(byType(rows, "confirmation-statement")[0]).toMatchObject({
      filterType: "shareholders",
      periodEnd: "2026-11-13",
      dueDate: "2026-11-27",
      source: "companies-house",
    });
    // A first period of more than 12 months is two accounting periods: two returns and two payments.
    expect(byType(rows, "ct600").map((row) => [row.periodStart, row.periodEnd, row.dueDate])).toEqual([
      ["2025-11-14", "2026-11-13", "2027-11-30"],
      ["2026-11-14", "2026-11-30", "2027-11-30"],
    ]);
    expect(byType(rows, "ct-payment").map((row) => [row.periodEnd, row.dueDate, row.kind, row.source])).toEqual([
      ["2026-11-13", "2027-08-14", "payment", "computed"],
      ["2026-11-30", "2027-09-01", "payment", "computed"],
    ]);
    expect(byType(rows, "ct600")[0].rule).toBe("ct600-12-months");
  });

  test("an 18-month period of account gives a 12-month and a 6-month accounting period", () => {
    const rows = companyRowsFromProfile(
      "acme",
      { accountsNextDue: "2027-09-30", accountsNextPeriodStart: "2025-07-01", accountsNextPeriodEnd: "2026-12-31" },
      READ_AT,
      "2026-11-29",
    );
    expect(byType(rows, "ct600").map((row) => [row.periodStart, row.periodEnd])).toEqual([
      ["2025-07-01", "2026-06-30"],
      ["2026-07-01", "2026-12-31"],
    ]);
  });

  test("an overdue company keeps its past due date on the accounts row", () => {
    const rows = companyRowsFromProfile(
      "acme",
      { accountsNextDue: "2026-01-31", accountsOverdue: true, accountsNextPeriodStart: "2024-05-01", accountsNextPeriodEnd: "2025-04-30" },
      READ_AT,
      "2026-11-29",
    );
    expect(byType(rows, "accounts")[0].dueDate).toBe("2026-01-31");
    expect(byType(rows, "ct600")[0].dueDate).toBe("2026-04-30");
  });

  test("the last filed period's tax rows are kept while its return is not yet due", () => {
    const profile = {
      accountsNextDue: "2027-12-31",
      accountsNextPeriodStart: "2026-04-01",
      accountsNextPeriodEnd: "2027-03-31",
      accountsLastPeriodStart: "2025-04-01",
      accountsLastPeriodEnd: "2026-03-31",
    };
    expect(byType(companyRowsFromProfile("acme", profile, READ_AT, "2026-11-29"), "ct600").map((row) => row.periodEnd)).toEqual([
      "2027-03-31",
      "2026-03-31",
    ]);
    expect(byType(companyRowsFromProfile("acme", profile, READ_AT, "2027-04-01"), "ct600").map((row) => row.periodEnd)).toEqual([
      "2027-03-31",
    ]);
  });

  test("a profile with no dates gives no rows", () => {
    expect(companyRowsFromProfile("acme", {}, READ_AT, "2026-11-29")).toEqual([]);
  });

  test("a profile read replaces only the business's accounts and confirmation statement rows", () => {
    const replaces = profileRowsOf("acme");
    expect(replaces({ businessId: "acme", type: "accounts" })).toBe(true);
    expect(replaces({ businessId: "acme", type: "confirmation-statement" })).toBe(true);
    expect(replaces({ businessId: "acme", type: "ct600" })).toBe(false);
    expect(replaces({ businessId: "acme", type: "ct-payment" })).toBe(false);
    expect(replaces({ businessId: "other", type: "accounts" })).toBe(false);
  });
});

describe("a sole trader's rows", () => {
  test("the tax year starts on 6 April", () => {
    expect(taxYearOf("2026-04-05")).toBe("2025-26");
    expect(taxYearOf("2026-04-06")).toBe("2026-27");
    expect(nextTaxYearStart("2026-04-05")).toBe("2026-04-06");
    expect(nextTaxYearStart("2026-11-29")).toBe("2027-04-06");
  });

  test("without Making Tax Digital for Income Tax only the Self Assessment payments, for two tax years", () => {
    const rows = soleTraderRows("sole", {}, READ_AT, "2026-11-29");
    expect(rows.map((row) => [row.type, row.dueDate])).toEqual([
      ["sa-payment-on-account", "2027-01-31"],
      ["sa-payment-on-account", "2027-07-31"],
      ["sa-balancing-payment", "2028-01-31"],
      ["sa-payment-on-account", "2028-01-31"],
      ["sa-payment-on-account", "2028-07-31"],
      ["sa-balancing-payment", "2029-01-31"],
    ]);
    // A row with no period is keyed by its due date.
    expect(rows[0]).toMatchObject({ date: "2027-01-31", kind: "payment", source: "computed" });
    expect(rows[0].periodEnd).toBeUndefined();
  });

  test("in Making Tax Digital for Income Tax with HMRC not read, the standard updates are added", () => {
    const rows = soleTraderRows("sole", { itsa: true }, READ_AT, "2026-11-29");
    expect(byType(rows, "itsa-quarterly-update")).toHaveLength(8);
    expect(byType(rows, "itsa-final-declaration").map((row) => row.dueDate)).toEqual(["2028-01-31", "2029-01-31"]);
  });

  test("once HMRC has been read, the standard updates are not written", () => {
    const rows = soleTraderRows("sole", { itsa: true, hmrcReadAt: READ_AT }, READ_AT, "2026-11-29");
    expect(byType(rows, "itsa-quarterly-update")).toEqual([]);
  });
});

describe("the writes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPutRows.mockResolvedValue({ written: 1, refreshed: 0, removed: 0, unwritten: [] });
    mockStopSecondsLeft.mockResolvedValue(0);
  });

  test("a company write replaces the profile rows and moves the refresh to tomorrow", async () => {
    await writeCompanyRows("user-1", { businessId: "acme" }, firstYearCompany, new Date(READ_AT));
    const [userSub, rows, replace, options] = mockPutRows.mock.calls[0];
    expect(userSub).toBe("user-1");
    expect(rows.length).toBeGreaterThan(0);
    expect(replace({ businessId: "acme", type: "ct600" })).toBe(false);
    expect(options).toEqual({ forBusiness: { id: "acme", set: { jobOn: "2026-11-30" } } });
  });

  test("a company write records the kind of the last accounts filed on the business", async () => {
    await writeCompanyRows("user-1", { businessId: "acme" }, { ...firstYearCompany, accountsLastType: "dormant" }, new Date(READ_AT));
    expect(mockPutRows.mock.calls[0][3]).toEqual({ forBusiness: { id: "acme", set: { jobOn: "2026-11-30", accountsType: "dormant" } } });

    await writeCompanyRows("user-1", { businessId: "acme" }, { ...firstYearCompany, accountsLastType: "<b>" }, new Date(READ_AT));
    expect(mockPutRows.mock.calls[1][3]).toEqual({ forBusiness: { id: "acme", set: { jobOn: "2026-11-30" } } });
  });

  test("a sole trader write replaces nothing and moves the refresh to the next 6 April", async () => {
    await writeSoleTraderRows("user-1", { businessId: "sole" }, new Date(READ_AT));
    const [, , replace, options] = mockPutRows.mock.calls[0];
    expect(replace({ businessId: "sole", type: "sa-payment-on-account" })).toBe(false);
    expect(options).toEqual({ forBusiness: { id: "sole", set: { jobOn: "2027-04-06" } } });
  });

  test("a company added during a Companies House stop is not read", async () => {
    mockStopSecondsLeft.mockResolvedValue(120);
    const readProfile = vi.fn();
    expect(await readAndWriteCompanyRows("user-1", { businessId: "acme", companyNumber: "00000001" }, readProfile)).toBe(false);
    expect(readProfile).not.toHaveBeenCalled();
  });

  test("a company added and answered 429 sets the stop and writes nothing", async () => {
    const readProfile = vi.fn().mockResolvedValue({ chResponse: { status: 429, headers: { "retry-after": "60" } }, profile: null });
    expect(await readAndWriteCompanyRows("user-1", { businessId: "acme", companyNumber: "00000001" }, readProfile)).toBe(false);
    expect(mockStop).toHaveBeenCalledWith("60");
    expect(mockPutRows).not.toHaveBeenCalled();
  });

  test("a company added is read once and its rows written", async () => {
    const readProfile = vi.fn().mockResolvedValue({ chResponse: { status: 200 }, profile: firstYearCompany });
    expect(await readAndWriteCompanyRows("user-1", { businessId: "acme", companyNumber: "00000001" }, readProfile)).toBe(true);
    expect(readProfile).toHaveBeenCalledWith("00000001");
    expect(mockPutRows).toHaveBeenCalledTimes(1);
  });
});
