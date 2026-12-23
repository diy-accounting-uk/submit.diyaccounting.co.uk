// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, vi } from "vitest";
import fs from "node:fs";
import JSZip from "jszip";

import { flatRateRefusal, flatRateWorkbookOf } from "@app/services/vatFlatRate.js";
import { FLAT_RATE_PRODUCTS, packageWithFlatRate, workbookOf } from "@app/test-helpers/flatRatePackage.js";

// The first test of each product writes its package.
vi.setConfig({ testTimeout: 120_000 });

describe.each(Object.entries(FLAT_RATE_PRODUCTS))("the VAT Flat Rate Scheme in a %s package", (product, { vatWorkbook }) => {
  test.each([
    ["a percentage", { rate: 12.5 }],
    ["a percentage as text", { rate: "12.5%" }],
    ["other text", { rate: "yes" }],
    ["a percentage from a later month", { rate: 9.5, month: "Nov" }],
  ])("is found by %s in the flat-rate cell, with the VAT workbook's tabs", async (_kind, options) => {
    const records = await flatRateWorkbookOf(await packageWithFlatRate(product, options));
    expect(records.workbook).toBe(vatWorkbook);
    expect(records.tabs).toHaveLength(5);
    expect(records.rateChanges).toBe(options.month === "Nov");
    expect(records.tabs[0]).toEqual({ sheet: "VATQtr1", periodEnd: "2025-06-30" });
  });

  test.each([
    ["is empty", {}],
    ["holds 0", { rate: 0 }],
  ])("is not found when the flat-rate cell %s", async (_kind, options) => {
    expect(await flatRateWorkbookOf(await packageWithFlatRate(product, options))).toBeNull();
  });

  test("is found whatever the sales and VAT files are called", async () => {
    const source = await JSZip.loadAsync(await packageWithFlatRate(product, { rate: 12.5 }));
    const renamed = new JSZip();
    const names = Object.keys(source.files).filter((name) => name.endsWith(".xlsx"));
    for (const [index, name] of names.entries())
      renamed.file(
        name.endsWith("/Financialaccounts.xlsx") ? "Financialaccounts.xlsx" : `file ${index}.xlsx`,
        await source.file(name).async("nodebuffer"),
      );
    expect((await flatRateWorkbookOf(await renamed.generateAsync({ type: "nodebuffer" }))).workbook).toBe(vatWorkbook);
  });

  test("is found by the words on the VAT tab when the file has no sales workbook, and not on a standard one", async () => {
    const flat = await workbookOf(await packageWithFlatRate(product, { rate: 12.5 }), vatWorkbook);
    expect(await flatRateWorkbookOf(flat)).toMatchObject({ workbook: vatWorkbook });
    expect(await flatRateWorkbookOf(await workbookOf(await packageWithFlatRate(product), vatWorkbook))).toBeNull();
  });
});

test("a workbook whose months hold different rates says to check boxes 6 and 7, and another says nothing of them", () => {
  const records = { workbook: "Vat.xlsx", tabs: [] };
  const words = "check boxes 6 and 7 against the sales and purchases of the quarter before you send the return.";
  expect(flatRateRefusal({ ...records, rateChanges: true })).toContain(words);
  expect(flatRateRefusal({ ...records, rateChanges: false })).not.toContain("boxes 6 and 7");
});

test.each(["box8", 8])("a Company VAT workbook alone is named as one when its box 8 is labelled %s", async (box8Label) => {
  const workbook = await workbookOf(await packageWithFlatRate("ltd", { rate: 12.5, box8Label }), "Vatreturns.xlsx");
  expect((await flatRateWorkbookOf(workbook)).workbook).toBe("Vatreturns.xlsx");
});

test("a DIYA-GL book and a workbook with no VAT are not spreadsheets on the scheme", async () => {
  const zip = new JSZip();
  for (const name of ["book.toml", "lines.jsonl"]) zip.file(name, fs.readFileSync(`mcp/test/fixtures/brickwork-pro-ltd-vat/${name}`));
  expect(await flatRateWorkbookOf(await zip.generateAsync({ type: "nodebuffer" }))).toBeNull();
  expect(await flatRateWorkbookOf(fs.readFileSync("videos/fixtures/diya-gl-taxi-driver.xlsx"))).toBeNull();
  expect(await flatRateWorkbookOf(Buffer.from("{}"))).toBeNull();
});
