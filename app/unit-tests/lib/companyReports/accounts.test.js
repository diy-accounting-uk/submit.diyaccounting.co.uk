// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/lib/companyReports/accounts.test.js

import { describe, test, expect, vi, beforeEach } from "vitest";

let historyAnswer;
const figuresByTransaction = new Map();
const figuresCalls = [];

vi.mock("@app/services/companiesHouseCache.js", () => ({
  cachedCompaniesHouseGetAllPages: async () => historyAnswer,
}));

vi.mock("@app/services/companiesHouseAccountsFigures.js", () => ({
  cachedAccountsFigures: async (companyNumber, item, options) => {
    figuresCalls.push({ transactionId: item.transaction_id, ...options });
    return figuresByTransaction.get(item.transaction_id) ?? { ok: false, status: 500 };
  },
}));

const { accountsReport, changesBetweenLatestYears, MAX_FILINGS } = await import("@app/lib/companyReports/accounts.js");

const READ_AT = "2026-11-20T10:00:00.000Z";

function accountsItem(year, { type = "AA", description = "accounts-with-accounts-type-total-exemption-full", madeUpDate } = {}) {
  return {
    transaction_id: `TX${year}`,
    category: "accounts",
    type,
    description,
    date: `${year}-10-01`,
    description_values: { made_up_date: madeUpDate ?? `${year}-03-31` },
  };
}

const history = (items, { truncated = false } = {}) => ({
  ok: true,
  data: { items, totalCount: items.length, truncated },
  readAt: READ_AT,
  fromCache: true,
});

// A mapped small company set with a profit and loss account: its own year and the year before.
function smallSet(year, current, prior, { averageEmployees = 3 } = {}) {
  return {
    ok: true,
    readAt: READ_AT,
    data: {
      transactionId: `TX${year}`,
      outcome: "mapped",
      type: "total-exemption-full",
      regime: "small",
      period: { start: `${year - 1}-04-01`, end: `${year}-03-31` },
      priorPeriod: { start: `${year - 2}-04-01`, end: `${year - 1}-03-31` },
      balanceSheet: { currentYear: current.balanceSheet, priorYear: prior.balanceSheet },
      profitAndLoss: { format: 1, currentYear: current.profitAndLoss, priorYear: prior.profitAndLoss },
      filleted: false,
      dormant: false,
      averageEmployees,
    },
  };
}

const year = (netAssets, cashAtBank, turnover, profit) => ({
  balanceSheet: { netAssets, cashAtBank, debtors: 1000, creditorsWithinOneYear: 2000, creditorsAfterOneYear: 3000 },
  profitAndLoss: { turnover, profit },
});

describe("lib/companyReports/accounts", () => {
  beforeEach(() => {
    figuresByTransaction.clear();
    figuresCalls.length = 0;
  });

  test("each year's figures come from the filing whose own year it is, with the prior year of the oldest as a last column", async () => {
    historyAnswer = history([accountsItem(2025), accountsItem(2024)]);
    figuresByTransaction.set("TX2025", smallSet(2025, year(12400, 5000, 60000, 3300), year(9100, 4000, 52000, 2400)));
    figuresByTransaction.set("TX2024", smallSet(2024, year(9100, 4100, 52000, 2400), year(7000, 3000, 45000, 1000)));

    const report = await accountsReport("00000001");
    expect(report.columns.map((column) => [column.periodEnd, column.transactionId, column.fromPriorYear])).toEqual([
      ["2025-03-31", "TX2025", false],
      ["2024-03-31", "TX2024", false],
      ["2023-03-31", "TX2024", true],
    ]);
    // The 2024 column reads the 2024 filing's own year, not the 2025 filing's prior year.
    expect(report.columns[1].figures.cashAtBank).toBe(4100);
    expect(report.columns[2].figures).toMatchObject({ netAssets: 7000, turnover: 45000, averageEmployees: null });
    expect(report.readAt).toBe(READ_AT);
    expect(report.partial).toBeUndefined();
  });

  test("the change between the two latest years is a signed amount and a percentage of the earlier figure", async () => {
    historyAnswer = history([accountsItem(2025), accountsItem(2024)]);
    figuresByTransaction.set("TX2025", smallSet(2025, year(12400, 0, 60000, -500), year(9100, 0, 52000, 2400)));
    figuresByTransaction.set("TX2024", smallSet(2024, year(9100, 0, 52000, 2400), year(7000, 0, 45000, 1000)));

    const { changes } = await accountsReport("00000001");
    expect(changes.netAssets).toEqual({ amount: 3300, percent: 36 });
    expect(changes.profit).toEqual({ amount: -2900, percent: -121 });
    // A zero earlier figure has no percentage.
    expect(changes.cashAtBank).toEqual({ amount: 0, percent: null });
  });

  test("a zero earlier figure gives the amount alone", () => {
    const columns = [
      { state: "figures", figures: { netAssets: 500 } },
      { state: "figures", figures: { netAssets: 0 } },
    ];
    expect(changesBetweenLatestYears(columns).netAssets).toEqual({ amount: 500, percent: null });
  });

  test("micro-entity and filleted accounts state no turnover or profit, and say why", async () => {
    historyAnswer = history([accountsItem(2025, { description: "accounts-with-accounts-type-micro-entity" }), accountsItem(2024)]);
    const micro = smallSet(2025, year(3089, 0, 0, 0), year(2656, 0, 0, 0));
    micro.data = { ...micro.data, regime: "micro", profitAndLoss: null };
    const filleted = smallSet(2024, year(2656, 0, 0, 0), year(2000, 0, 0, 0));
    filleted.data = { ...filleted.data, filleted: true, profitAndLoss: null };
    figuresByTransaction.set("TX2025", micro);
    figuresByTransaction.set("TX2024", filleted);

    const { columns, changes } = await accountsReport("00000001");
    expect(columns[0]).toMatchObject({ profitAndLossNotStated: "micro-entity", accountsType: "micro-entity" });
    expect(columns[0].figures.turnover).toBeNull();
    expect(columns[1].profitAndLossNotStated).toBe("filleted");
    expect(changes.turnover).toBeUndefined();
    expect(changes.netAssets).toEqual({ amount: 433, percent: 16 });
  });

  test("dormant accounts state the balance sheet only", async () => {
    historyAnswer = history([accountsItem(2025, { description: "accounts-with-accounts-type-dormant" })]);
    const dormant = smallSet(2025, year(100, 100, 0, 0), year(100, 100, 0, 0));
    dormant.data = { ...dormant.data, regime: "micro", dormant: true, profitAndLoss: null };
    figuresByTransaction.set("TX2025", dormant);

    const { columns } = await accountsReport("00000005");
    expect(columns[0]).toMatchObject({ dormant: true, profitAndLossNotStated: "dormant" });
  });

  test("a set filed on paper and a set the reader refused each say so in their column, with nothing guessed", async () => {
    historyAnswer = history([accountsItem(2025), accountsItem(2024), accountsItem(2023)]);
    figuresByTransaction.set("TX2025", smallSet(2025, year(12400, 5000, 60000, 3300), year(9100, 4000, 52000, 2400)));
    figuresByTransaction.set("TX2024", { ok: true, readAt: READ_AT, data: { transactionId: "TX2024", outcome: "paper" } });
    figuresByTransaction.set("TX2023", {
      ok: true,
      readAt: READ_AT,
      data: { transactionId: "TX2023", outcome: "unreadable", reason: "Current year: the balance sheet does not balance." },
    });

    const { columns, changes } = await accountsReport("00000001");
    expect(columns.map((column) => column.state)).toEqual(["figures", "paper", "unreadable"]);
    expect(columns[1].figures).toBeUndefined();
    expect(columns[2].reason).toBe("Current year: the balance sheet does not balance.");
    expect(changes).toEqual({});
  });

  test("only the oldest accounts filing of a history read to its end is read as first accounts", async () => {
    historyAnswer = history([accountsItem(2025), accountsItem(2024)]);
    await accountsReport("00000001");
    expect(figuresCalls).toEqual([
      { transactionId: "TX2025", firstAccounts: false },
      { transactionId: "TX2024", firstAccounts: true },
    ]);

    figuresCalls.length = 0;
    historyAnswer = history([accountsItem(2025), accountsItem(2024)], { truncated: true });
    await accountsReport("00000001");
    expect(figuresCalls.every((call) => call.firstAccounts === false)).toBe(true);
  });

  test("reads at most five filings, and an amended set replaces the set it amends", async () => {
    historyAnswer = history([
      accountsItem(2025, { type: "AAMD", description: "accounts-amended-with-accounts-type-total-exemption-full" }),
      accountsItem(2025),
      ...[2024, 2023, 2022, 2021, 2020].map((filedYear) => accountsItem(filedYear)),
    ]);
    historyAnswer.data.items[0].transaction_id = "TX2025AMD";
    await accountsReport("00000001");
    expect(figuresCalls.map((call) => call.transactionId)).toEqual(["TX2025AMD", "TX2024", "TX2023", "TX2022", "TX2021"]);
    expect(figuresCalls).toHaveLength(MAX_FILINGS);
  });

  test("a 429 part way reads no further filing and answers what it read as partial", async () => {
    historyAnswer = history([accountsItem(2025), accountsItem(2024), accountsItem(2023)]);
    figuresByTransaction.set("TX2025", smallSet(2025, year(12400, 5000, 60000, 3300), year(9100, 4000, 52000, 2400)));
    figuresByTransaction.set("TX2024", { ok: false, status: 429, retryAfterSeconds: 90 });

    const report = await accountsReport("00000001");
    expect(report).toMatchObject({ partial: true, retryAfterSeconds: 90 });
    expect(report.columns.map((column) => column.state)).toEqual(["figures", "not-read", "not-read"]);
    expect(figuresCalls.map((call) => call.transactionId)).toEqual(["TX2025", "TX2024"]);
  });

  test("a company with no accounts filings has no columns, and an unknown company says so", async () => {
    historyAnswer = history([{ transaction_id: "TXINC", category: "incorporation", type: "NEWINC" }]);
    expect(await accountsReport("00000007")).toMatchObject({ columns: [], changes: {} });

    historyAnswer = { ok: false, status: 404, readAt: READ_AT, partialItems: [] };
    expect(await accountsReport("99999999")).toMatchObject({ notFound: true, columns: [] });
  });
});
