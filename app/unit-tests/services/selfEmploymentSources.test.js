// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/selfEmploymentSources.test.js

import { describe, expect, test } from "vitest";
import { selfEmploymentSourcesFromBook } from "@app/services/selfEmploymentSources.js";

const book = {
  entityInformation: { "diya-gl:product": "SelfEmployed" },
  accounts: {
    sales: { 4000: { accountMainDescription: "Building work" }, 4003: { accountMainDescription: "Other work" } },
    purchases: { 5400: { accountMainDescription: "Repairs" }, 5900: { accountMainDescription: "Equipment" } },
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
    const lines = [line("sales", "4000", "2025-05-01"), line("sales", "4000", "2025-06-01"), line("sales", "4003", "2025-06-02")];
    expect(selfEmploymentSourcesFromBook(book, [...lines, line("purchases", 5400, "2025-07-05")], PERIOD)).toEqual({
      turnover: ["Building work", "Other work"],
      maintenanceCosts: ["Repairs"],
    });
  });

  test("leave out a later line, an earlier year's line, a proposed line, a journal and an account no figure takes", () => {
    const lines = [
      line("sales", "4000", "2025-07-06"),
      line("sales", "4000", "2025-03-31"),
      line("sales", "4000", "2025-05-01", { postingStatus: "proposed" }),
      line("journal", "4000", "2025-05-01"),
      line("purchases", "5900", "2025-05-01"),
    ];
    expect(selfEmploymentSourcesFromBook(book, lines, PERIOD)).toEqual({});
  });

  test("have the fields of the chart that a Basic Sole Trader book is kept on", () => {
    const taxiChart = {
      entityInformation: { "diya-gl:product": "BasicSoleTrader" },
      accounts: { purchases: { 5100: { accountMainDescription: "Fuel" }, 7000: { accountMainDescription: "Fixed assets" } } },
    };
    expect(selfEmploymentSourcesFromBook(taxiChart, [line("purchases", "5100", "2025-05-01")], PERIOD)).toEqual({
      carVanTravelExpenses: ["Fuel"],
    });
  });

  test("take the first days of April of a book that starts on 1 April", () => {
    expect(selfEmploymentSourcesFromBook(book, [line("sales", "4000", "2025-04-01")], PERIOD)).toEqual({ turnover: ["Building work"] });
  });
});
