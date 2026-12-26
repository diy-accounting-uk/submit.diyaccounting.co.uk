// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/selfEmploymentSources.test.js

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parseDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { selfEmploymentSourcesFromBook } from "@app/services/selfEmploymentSources.js";

const book = {
  entityInformation: { "diya-gl:product": "SelfEmployed" },
  accounts: {
    sales: { "sales-product-a": { accountMainDescription: "Building work" }, "other-income": { accountMainDescription: "Other work" } },
    purchases: {
      "repairs-and-maintenance": { accountMainDescription: "Repairs" },
      "fixed-asset-purchases": { accountMainDescription: "Equipment" },
    },
  },
};
const line = (sourceJournalID, accountMainID, postingDate, more = {}) => ({
  sourceJournalID,
  accountMainID,
  postingDate,
  amount: 10,
  ...more,
});
const PERIOD = { periodStart: "2025-04-06", periodEnd: "2025-07-05" };

describe("the accounts behind each figure of a quarterly update", () => {
  test("are named once each, under HMRC's field", () => {
    const lines = [
      line("sales", "sales-product-a", "2025-05-01"),
      line("sales", "sales-product-a", "2025-06-01"),
      line("sales", "other-income", "2025-06-02"),
    ];
    expect(selfEmploymentSourcesFromBook(book, [...lines, line("purchases", "repairs-and-maintenance", "2025-07-05")], PERIOD)).toEqual({
      turnover: ["Building work", "Other work"],
      maintenanceCosts: ["Repairs"],
    });
  });

  test("leave out a later line, an earlier year's line, a proposed line, a journal and an account no figure takes", () => {
    const lines = [
      line("sales", "sales-product-a", "2025-07-06"),
      line("sales", "sales-product-a", "2025-03-31"),
      line("sales", "sales-product-a", "2025-05-01", { postingStatus: "proposed" }),
      line("journal", "sales-product-a", "2025-05-01"),
      line("purchases", "fixed-asset-purchases", "2025-05-01"),
    ];
    expect(selfEmploymentSourcesFromBook(book, lines, PERIOD)).toEqual({});
  });

  test("have the fields of the chart that a Basic Sole Trader book is kept on", () => {
    const taxiChart = {
      entityInformation: { "diya-gl:product": "BasicSoleTrader" },
      accounts: {
        purchases: { "fuel": { accountMainDescription: "Fuel" }, "fixed-asset-purchases": { accountMainDescription: "Fixed assets" } },
      },
    };
    expect(selfEmploymentSourcesFromBook(taxiChart, [line("purchases", "fuel", "2025-05-01")], PERIOD)).toEqual({
      carVanTravelExpenses: ["Fuel"],
    });
  });

  test("take the first days of April of a book that starts on 1 April", () => {
    expect(selfEmploymentSourcesFromBook(book, [line("sales", "sales-product-a", "2025-04-01")], PERIOD)).toEqual({
      turnover: ["Building work"],
    });
  });

  const FIXTURES = "mcp/test/fixtures";
  const QUARTER_ENDS = ["2025-07-05", "2025-10-05", "2026-01-05", "2026-04-05"];
  const sourcesOfFixture = (name, periodEnd) => {
    const { book: opened, lines } = parseDiyaGlData(
      readFileSync(`${FIXTURES}/${name}/book.toml`, "utf8"),
      readFileSync(`${FIXTURES}/${name}/lines.jsonl`, "utf8"),
    );
    return selfEmploymentSourcesFromBook(opened, lines, { periodStart: "2025-04-06", periodEnd });
  };

  test.each([
    [
      "every-account-se",
      ["Sales product A", "Sales product B", "Sales product C", "Other income"],
      ["Travel and hotels", "Motor vehicle expenses"],
    ],
    [
      "every-account-bst",
      ["Sales product A", "Sales product B", "Sales product C", "Other income", "Investment grants received", "Bad debts written off"],
      ["Travel and hotels", "Motor vehicle expenses"],
    ],
    [
      "every-account-bst-taxi-chart",
      ["Fares", "Other business income", "Sales product C", "Other income", "Investment grants received"],
      ["Fuel", "Car hire", "Repairs and maintenance", "Road tax and insurance"],
    ],
    ["every-account-taxi", ["Fares"], ["Fuel", "Car hire", "Repairs and maintenance", "Road tax and insurance"]],
  ])("of %s are the same in numbers and in long codes, for each quarter", (name, turnover, carVanTravelExpenses) => {
    for (const periodEnd of QUARTER_ENDS) {
      expect(sourcesOfFixture(`${name}-long-codes`, periodEnd), periodEnd).toEqual(sourcesOfFixture(name, periodEnd));
    }
    expect(sourcesOfFixture(name, QUARTER_ENDS.at(-1))).toMatchObject({ turnover, carVanTravelExpenses });
  });
});
