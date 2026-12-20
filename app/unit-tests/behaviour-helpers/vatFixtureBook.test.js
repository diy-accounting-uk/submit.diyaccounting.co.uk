// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  FIXTURE_BOOK_FILE_NAME,
  anyTaxYearResources,
  assertDerivableFromBook,
  fixtureBookText,
  linkOnOrigin,
  prepareFixtureVatHandoff,
  vatFixtureFigures,
} from "../../../behaviour-tests/helpers/vat-fixture-book.js";

const SALES_ONLY = { vatDueSales: "1000.00", totalValueSalesExVAT: "5000" };
const SALES_AND_PURCHASES = {
  vatDueSales: "1500.00",
  vatDueAcquisitions: "0.00",
  vatReclaimedCurrPeriod: "300.00",
  totalValueSalesExVAT: "7500",
  totalValuePurchasesExVAT: "1500",
  totalValueGoodsSuppliedExVAT: "0",
  totalAcquisitionsExVAT: "0",
};

function decodedHandoff(link) {
  const encoded = new URL(link).hash.slice("#books=".length);
  return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
}

describe("vat-fixture-book", () => {
  const savedBaseUrl = process.env.DIY_SUBMIT_BASE_URL;
  beforeAll(() => {
    process.env.DIY_SUBMIT_BASE_URL = "https://submit.example/";
  });
  afterAll(() => {
    if (savedBaseUrl === undefined) delete process.env.DIY_SUBMIT_BASE_URL;
    else process.env.DIY_SUBMIT_BASE_URL = savedBaseUrl;
  });

  test("the seven figures become numbers and a missing figure is 0", () => {
    expect(vatFixtureFigures(SALES_ONLY)).toEqual({
      vatDueSales: 1000,
      vatDueAcquisitions: 0,
      vatReclaimedCurrPeriod: 0,
      totalValueSalesExVAT: 5000,
      totalValuePurchasesExVAT: 0,
      totalValueGoodsSuppliedExVAT: 0,
      totalAcquisitionsExVAT: 0,
    });
    expect(() => vatFixtureFigures({ vatDueSales: "ten" })).toThrow(/vatDueSales is not a number/);
  });

  test.each([
    [{ vatDueAcquisitions: 200 }, /vatDueAcquisitions is 200; a book derives it as 0/],
    [{ totalValueGoodsSuppliedExVAT: 1 }, /totalValueGoodsSuppliedExVAT is 1/],
    [{ totalAcquisitionsExVAT: 1 }, /totalAcquisitionsExVAT is 1/],
    [{ totalValueSalesExVAT: 10.5, vatDueSales: 2.1 }, /whole pounds/],
    [{ vatDueSales: 50 }, /vatDueSales has no sales/],
    [{ vatReclaimedCurrPeriod: 50 }, /vatReclaimedCurrPeriod has no purchases/],
  ])("figures no book gives are refused: %o", (boxes, message) => {
    expect(() => assertDerivableFromBook(vatFixtureFigures(boxes))).toThrow(message);
  });

  test("the book is a VAT-registered sole trader whose year ends with the quarter", () => {
    const { toml, jsonl } = fixtureBookText({
      periodStart: "2017-01-01",
      periodEnd: "2017-03-31",
      figures: vatFixtureFigures(SALES_AND_PURCHASES),
    });
    expect(toml).toContain("periodCoveredStart = 2016-04-01");
    expect(toml).toContain("periodCoveredEnd = 2017-03-31");
    expect(toml).toContain('"diya-gl:vatRegistered" = true');
    const lines = jsonl.split("\n").map((line) => JSON.parse(line));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ sourceJournalID: "sales", postingDate: "2017-01-01", amount: 9000, taxRate: 0.2 });
    expect(lines[1]).toMatchObject({ sourceJournalID: "purchases", postingDate: "2017-01-01", amount: 1800, taxRate: 0.2 });
  });

  test("a tax year the engine does not carry reads the nearest one with its years moved", async () => {
    const resources = anyTaxYearResources();
    const moved = await resources.readText("data/se-2016-2017.toml");
    const carried = await resources.readText("data/se-2020-2021.toml");
    expect(moved).not.toBe(carried);
    expect(moved).toBe(carried.replace(/\b(2020|2021|2022)\b/g, (year) => String(Number(year) - 4)));
    expect(await resources.readText("data/se-2024-2025.toml")).toContain("2024");
  });

  test.each([
    ["2017-01-01", "2017-03-31", SALES_ONLY],
    ["2017-04-01", "2017-06-30", SALES_AND_PURCHASES],
    ["2024-01-01", "2024-03-31", SALES_AND_PURCHASES],
    ["2028-01-01", "2028-03-31", { vatDueSales: "166.67", totalValueSalesExVAT: "5000", totalValuePurchasesExVAT: "4000" }],
  ])("the hand-off for %s to %s carries the wanted figures", async (periodStart, periodEnd, boxes) => {
    const prepared = await prepareFixtureVatHandoff({ periodStart, periodEnd, boxes });
    const wanted = vatFixtureFigures(boxes);
    expect(prepared.figures).toEqual(wanted);
    expect(prepared.period).toEqual({ periodStart, periodEnd });
    const handoff = decodedHandoff(prepared.link);
    expect(handoff).toMatchObject({
      kind: "vat",
      sourceFileName: FIXTURE_BOOK_FILE_NAME,
      period: { periodStart, periodEnd },
      figures: wanted,
    });
    expect(new URL(prepared.link).origin).toBe("https://submit.example");
    expect(new URL(prepared.link).pathname).toBe("/hmrc/vat/submitVat.html");
  });

  test("the link moves to the origin of the page under test and keeps its path, query and fragment", () => {
    const link = "https://submit.example/hmrc/vat/submitVat.html?utm_source=unknown&utm_medium=mcp#books=abc";
    expect(linkOnOrigin(link, "http://127.0.0.1:3500/index.html")).toBe(
      "http://127.0.0.1:3500/hmrc/vat/submitVat.html?utm_source=unknown&utm_medium=mcp#books=abc",
    );
  });
});
