// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/functions/dueListRefresh.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

const mockQueryJobsDue = vi.fn();
const mockPutRows = vi.fn();
vi.mock("@app/data/dynamoDbDueListRepository.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    queryJobsDue: (...args) => mockQueryJobsDue(...args),
    putRows: (...args) => mockPutRows(...args),
    getSeen: (...args) => mockGetSeen(...args),
    putSeen: (...args) => mockPutSeen(...args),
  };
});
const mockGetSeen = vi.fn();
const mockPutSeen = vi.fn();
const mockGetAccountSettings = vi.fn();
vi.mock("@app/data/dynamoDbBundleRepository.js", async (importOriginal) => ({
  ...(await importOriginal()),
  getAccountSettings: (...args) => mockGetAccountSettings(...args),
}));
const mockRequestCustomerEmail = vi.fn();
vi.mock("@app/lib/customerEmailRequest.js", () => ({ requestCustomerEmail: (...args) => mockRequestCustomerEmail(...args) }));
const mockStopSecondsLeft = vi.fn();
const mockStop = vi.fn();
vi.mock("@app/services/companiesHouseLookupLimit.js", () => ({
  companiesHouseStopSecondsLeft: (...args) => mockStopSecondsLeft(...args),
  stopCompaniesHouseLookups: (...args) => mockStop(...args),
}));
const mockEmitMetric = vi.fn();
vi.mock("@app/lib/emfMetrics.js", () => ({ emitMetric: (...args) => mockEmitMetric(...args) }));

const { refreshDueList, CALL_SPACING_MS, RUN_LIMIT_MS } = await import("@app/functions/account/dueListRefresh.js");
const { DueListBusinessMissingError } = await import("@app/data/dynamoDbDueListRepository.js");

const START = Date.parse("2026-11-29T10:00:00.000Z");
const PROFILE = {
  accountsNextDue: "2027-08-31",
  accountsNextPeriodStart: "2025-12-01",
  accountsNextPeriodEnd: "2026-11-30",
  confirmationStatementNextDue: "2027-01-14",
  confirmationStatementNextMadeUpTo: "2026-12-31",
};

function company(id, companyNumber, sub = `sub-${id}`) {
  return { sk: `business#${id}`, businessId: id, kind: "company", companyNumber, sub, job: "refresh", jobOn: "2026-11-29" };
}

// A clock the waits move on, so the pace and the time limit are seen without real time passing.
function clock() {
  let time = START;
  return {
    now: () => time,
    wait: vi.fn(async (milliseconds) => {
      time += milliseconds;
    }),
    advance: (milliseconds) => {
      time += milliseconds;
    },
  };
}

const answered = (profile = PROFILE) => ({ chResponse: { ok: true, status: 200 }, profile });

function watched(id, companyNumber, sub = `sub-${id}`) {
  return {
    sk: `business#${id}`,
    businessId: id,
    kind: "watched",
    label: companyNumber,
    companyNumber,
    sub,
    job: "refresh",
    jobOn: "2026-11-29",
  };
}

// A page of filing history as Companies House answers it, newest first.
const historyPage = (...items) => ({
  ok: true,
  status: 200,
  data: { items: items.map(([transactionId, date, category, type]) => ({ transaction_id: transactionId, date, category, type })) },
});

describe("the due list refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPutRows.mockResolvedValue({ written: 1, refreshed: 0, removed: 0, unwritten: [] });
    mockStopSecondsLeft.mockResolvedValue(0);
    mockGetSeen.mockResolvedValue(null);
    mockPutSeen.mockResolvedValue(undefined);
    mockGetAccountSettings.mockResolvedValue({ watchAlerts: true });
    mockRequestCustomerEmail.mockResolvedValue({ requested: true });
  });

  describe("watched companies", () => {
    test("reads a company that two accounts watch once, and moves both reads to tomorrow", async () => {
      mockQueryJobsDue.mockResolvedValue([watched("w1", "00000001", "sub-1"), watched("w2", "00000001", "sub-2")]);
      const readHistory = vi.fn().mockResolvedValue(historyPage(["t1", "2026-11-20", "accounts", "AA"]));
      const { now, wait } = clock();

      const outcome = await refreshDueList({ now, wait, readProfile: vi.fn(), readHistory });

      expect(readHistory).toHaveBeenCalledTimes(1);
      expect(readHistory).toHaveBeenCalledWith("00000001");
      expect(mockPutRows.mock.calls.map((call) => [call[0], call[3]])).toEqual([
        ["sub-1", { forBusiness: { id: "w1", set: { jobOn: "2026-11-30" } } }],
        ["sub-2", { forBusiness: { id: "w2", set: { jobOn: "2026-11-30" } } }],
      ]);
      expect(outcome).toMatchObject({ historiesRead: 1, companiesRead: 0 });
    });

    test("the first read records what the account sees and sends nothing", async () => {
      mockQueryJobsDue.mockResolvedValue([watched("w1", "00000001", "sub-1")]);
      const readHistory = vi
        .fn()
        .mockResolvedValue(historyPage(["t2", "2026-11-20", "accounts", "AA"], ["t1", "2026-10-01", "officers", "AP01"]));
      const { now, wait } = clock();

      const outcome = await refreshDueList({ now, wait, readProfile: vi.fn(), readHistory });

      expect(mockPutSeen).toHaveBeenCalledWith("sub-1", "00000001", { lastTransactionId: "t2", lastTransactionDate: "2026-11-20" });
      expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
      expect(outcome.alertEmails).toBe(0);
    });

    test("filings newer than the last seen go in one email per account, with the next last seen recorded", async () => {
      mockQueryJobsDue.mockResolvedValue([watched("w1", "00000001", "sub-1"), watched("w2", "00000002", "sub-1")]);
      mockGetSeen.mockResolvedValue({ lastTransactionId: "t1", lastTransactionDate: "2026-10-01" });
      const readHistory = vi
        .fn()
        .mockResolvedValueOnce(historyPage(["t2", "2026-11-20", "accounts", "AA"], ["t1", "2026-10-01", "officers", "AP01"]))
        .mockResolvedValueOnce(historyPage(["t1", "2026-10-01", "officers", "AP01"]));
      const { now, wait } = clock();

      const outcome = await refreshDueList({ now, wait, readProfile: vi.fn(), readHistory });

      expect(mockRequestCustomerEmail).toHaveBeenCalledTimes(1);
      expect(mockRequestCustomerEmail).toHaveBeenCalledWith({
        kind: "watched-company-filed",
        userSub: "sub-1",
        data: {
          companies: [
            { companyNumber: "00000001", label: "00000001", filings: [{ date: "2026-11-20", category: "accounts", type: "AA" }] },
          ],
        },
      });
      expect(mockPutSeen.mock.calls).toEqual([["sub-1", "00000001", { lastTransactionId: "t2", lastTransactionDate: "2026-11-20" }]]);
      expect(outcome.alertEmails).toBe(1);
    });

    test("an account that last chose Welsh gets its watch alert in Welsh", async () => {
      mockQueryJobsDue.mockResolvedValue([watched("w1", "00000001", "sub-1")]);
      mockGetSeen.mockResolvedValue({ lastTransactionId: "t1", lastTransactionDate: "2026-10-01" });
      mockGetAccountSettings.mockResolvedValue({ watchAlerts: true, language: "cy" });
      const readHistory = vi
        .fn()
        .mockResolvedValue(historyPage(["t2", "2026-11-20", "accounts", "AA"], ["t1", "2026-10-01", "officers", "AP01"]));
      const { now, wait } = clock();

      await refreshDueList({ now, wait, readProfile: vi.fn(), readHistory });

      expect(mockRequestCustomerEmail.mock.calls[0][0].data.language).toBe("cy");
    });

    test("an account with watch alerts off gets no email, and its last seen still moves on", async () => {
      mockQueryJobsDue.mockResolvedValue([watched("w1", "00000001", "sub-1")]);
      mockGetSeen.mockResolvedValue({ lastTransactionId: "t1", lastTransactionDate: "2026-10-01" });
      mockGetAccountSettings.mockResolvedValue({});
      const readHistory = vi
        .fn()
        .mockResolvedValue(historyPage(["t2", "2026-11-20", "accounts", "AA"], ["t1", "2026-10-01", "officers", "AP01"]));
      const { now, wait } = clock();

      await refreshDueList({ now, wait, readProfile: vi.fn(), readHistory });

      expect(mockRequestCustomerEmail).not.toHaveBeenCalled();
      expect(mockPutSeen).toHaveBeenCalledTimes(1);
    });

    test("a history read shares the pace with the profile reads, and a 429 on it stops the run", async () => {
      mockQueryJobsDue.mockResolvedValue([company("a", "00000001"), watched("w1", "00000002"), watched("w2", "00000003")]);
      const readProfile = vi.fn().mockResolvedValue(answered());
      const readHistory = vi.fn().mockResolvedValue({ ok: false, status: 429, headers: { "retry-after": "60" } });
      const { now, wait } = clock();

      const outcome = await refreshDueList({ now, wait, readProfile, readHistory });

      expect(wait.mock.calls.map(([milliseconds]) => milliseconds)).toEqual([CALL_SPACING_MS]);
      expect(readHistory).toHaveBeenCalledTimes(1);
      expect(mockStop).toHaveBeenCalledWith("60");
      expect(outcome).toMatchObject({ companiesRead: 1, rateLimited: 1, stoppedEarly: true });
    });
  });

  test("reads a company that two accounts hold once, and writes the rows of both", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001", "sub-1"), company("b", "00000001", "sub-2")]);
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });

    expect(mockQueryJobsDue).toHaveBeenCalledWith("refresh", "2026-11-29");
    expect(readProfile).toHaveBeenCalledTimes(1);
    expect(mockPutRows.mock.calls.map((call) => call[0])).toEqual(["sub-1", "sub-2"]);
    expect(mockPutRows.mock.calls[0][3]).toEqual({ forBusiness: { id: "a", set: { jobOn: "2026-11-30" } } });
    expect(outcome).toMatchObject({ companiesRead: 1, rateLimited: 0, failures: 0, stoppedEarly: false });
    expect(mockEmitMetric).toHaveBeenCalledWith(expect.objectContaining({ metricName: "DueListCompaniesRead", value: 1 }));
  });

  test("makes one call each 6 seconds, with no wait before the first", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001"), company("b", "00000002"), company("c", "00000003")]);
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    await refreshDueList({ now, wait, readProfile });
    expect(readProfile).toHaveBeenCalledTimes(3);
    expect(wait.mock.calls).toEqual([[CALL_SPACING_MS], [CALL_SPACING_MS]]);
  });

  test("reads the stop before each call, and stops while a stop is set", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001"), company("b", "00000002")]);
    mockStopSecondsLeft.mockResolvedValueOnce(0).mockResolvedValueOnce(90);
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });
    expect(mockStopSecondsLeft).toHaveBeenCalledTimes(2);
    expect(readProfile).toHaveBeenCalledTimes(1);
    expect(outcome.stoppedEarly).toBe(true);
  });

  test("a 429 writes the stop with Companies House's Retry-After and ends the run", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001"), company("b", "00000002")]);
    const readProfile = vi.fn().mockResolvedValue({ chResponse: { status: 429, headers: { "retry-after": "300" } }, profile: null });
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });
    expect(mockStop).toHaveBeenCalledWith("300");
    expect(readProfile).toHaveBeenCalledTimes(1);
    expect(mockPutRows).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ rateLimited: 1, stoppedEarly: true });
    expect(mockEmitMetric).toHaveBeenCalledWith(expect.objectContaining({ metricName: "DueListCompaniesHouse429", value: 1 }));
  });

  test("ends after 13 minutes and leaves the rest for the next hour", async () => {
    const many = Array.from({ length: 200 }, (_, index) => company(`c${index}`, String(index).padStart(8, "0")));
    mockQueryJobsDue.mockResolvedValue(many);
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });
    expect(readProfile).toHaveBeenCalledTimes(RUN_LIMIT_MS / CALL_SPACING_MS);
    expect(outcome.stoppedEarly).toBe(true);
  });

  test("a company Companies House cannot answer is a failure and is read again tomorrow", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001")]);
    const readProfile = vi.fn().mockResolvedValue({ chResponse: { status: 404 }, profile: null });
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });
    expect(outcome.failures).toBe(1);
    expect(mockPutRows).toHaveBeenCalledWith("sub-a", [], expect.any(Function), { forBusiness: { id: "a", set: { jobOn: "2026-11-30" } } });
  });

  test("a sole trader's rows are written with no call, the Income Tax updates only while HMRC is not read", async () => {
    mockQueryJobsDue.mockResolvedValue([
      { sk: "business#s1", businessId: "s1", kind: "sole-trader", itsa: true, sub: "sub-s1", job: "refresh", jobOn: "2026-11-29" },
      {
        sk: "business#s2",
        businessId: "s2",
        kind: "sole-trader",
        itsa: true,
        hmrcReadAt: "2026-11-01T00:00:00.000Z",
        sub: "sub-s2",
        job: "refresh",
        jobOn: "2026-11-29",
      },
    ]);
    const readProfile = vi.fn();
    const { now, wait } = clock();
    const outcome = await refreshDueList({ now, wait, readProfile });
    expect(readProfile).not.toHaveBeenCalled();
    expect(outcome.soleTraders).toBe(2);
    const typesOf = (call) => new Set(call[1].map((row) => row.type));
    expect(typesOf(mockPutRows.mock.calls[0]).has("itsa-quarterly-update")).toBe(true);
    expect(typesOf(mockPutRows.mock.calls[1]).has("itsa-quarterly-update")).toBe(false);
    expect(mockPutRows.mock.calls[0][3]).toEqual({ forBusiness: { id: "s1", set: { jobOn: "2027-04-06" } } });
  });

  test("an account that removed the business meanwhile does not stop the run", async () => {
    mockQueryJobsDue.mockResolvedValue([company("a", "00000001", "sub-1"), company("b", "00000001", "sub-2")]);
    mockPutRows.mockRejectedValueOnce(new DueListBusinessMissingError()).mockResolvedValue({ written: 1 });
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    await refreshDueList({ now, wait, readProfile });
    expect(mockPutRows).toHaveBeenCalledTimes(2);
  });

  test("passes over the rows the index also returns, and businesses with no sub", async () => {
    mockQueryJobsDue.mockResolvedValue([
      { sk: "row#a#accounts#2026-11-30", job: "refresh" },
      { ...company("a", "00000001"), sub: undefined },
    ]);
    const readProfile = vi.fn().mockResolvedValue(answered());
    const { now, wait } = clock();
    await refreshDueList({ now, wait, readProfile });
    expect(readProfile).toHaveBeenCalledTimes(1);
    expect(mockPutRows).not.toHaveBeenCalled();
  });
});
