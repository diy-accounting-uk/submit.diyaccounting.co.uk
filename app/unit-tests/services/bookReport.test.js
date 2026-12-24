// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/unit-tests/services/bookReport.test.js
// The report of a DIYA-GL book that states no tax rates, as a DIYA-GL page starts it, and each place that makes one.

import { describe, expect, test } from "vitest";
import { buildFileReportDocument } from "@diy-accounting-uk/diya-gl/dist/app/bin/export.js";
import { readBookSource } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { versionOf, writeHistoryFile } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-portable-history.js";
import { loadTaxDataForBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/product-workbook.js";
import { PRODUCTS, productModule } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { bookWithRates, reportOfBook, withoutAddedRates } from "@app/services/bookReport.js";
import { storedVersionsOf } from "@app/lib/bookHistory.js";

const startOf = (product) => ({ product, businessName: "Harbour Bakery", yearEnd: product === "ltd" ? "2027-03-31" : "2027-04-05" });
const saleIn = (book, amount) => {
  const [account] = Object.keys(book.accounts.sales);
  return { entryNumber: "S1", postingDate: "2026-05-04", sourceJournalID: "sales", accountMainID: account, amount, amountCurrency: "GBP" };
};

describe("the report of a DIYA-GL book", () => {
  test.each(["bst", "taxi", "se", "ltd"])(
    "a new %s book that states no rates takes its own year's, and is not changed",
    async (product) => {
      const book = buildNewBook(startOf(product));
      const before = structuredClone(book);
      const lines = [saleIn(book, 40000)];
      const withRates = buildNewBook(startOf(product), await loadTaxDataForBook(book));

      const report = await reportOfBook(book, lines);
      expect(report.values).toEqual(buildFileReportDocument(withRates, lines, product, productModule(product)).values);
      expect(book).toEqual(before);
    },
  );

  test("a rate that the book states stands, with the year's beside it", async () => {
    const book = { ...buildNewBook(startOf("se")), tax: { nationalInsurance: { class4MainRate: 0.5 } } };
    const { tax } = await bookWithRates(book);
    expect([tax.nationalInsurance.class4MainRate, tax.nationalInsurance.class2WeeklyRate]).toEqual([0.5, 3.65]);
    const lines = [saleIn(book, 40000)];
    const { tax: _stated, ...unstated } = book;
    expect((await reportOfBook(book, lines)).values).not.toEqual((await reportOfBook(unstated, lines)).values);
  });

  test("a book that states what the engine asks for is taken as it is", async () => {
    const book = { ...buildNewBook(startOf("se")), tax: { nationalInsurance: { class2WeeklyRate: 3 } } };
    expect(await bookWithRates(book)).toBe(book);
    const company = buildNewBook(startOf("ltd"));
    expect(await bookWithRates(company)).toBe(company);
  });

  test("an edited book keeps what the person states and what the edit states, and no rate that was added", async () => {
    const book = buildNewBook(startOf("se"));
    const rated = await bookWithRates(book);
    expect(withoutAddedRates({ ...rated, notes: "x" }, rated, book)).toEqual({ ...book, notes: "x" });

    const stated = { ...book, tax: { vat: { flatRateScheme: true } } };
    const ratedVat = await bookWithRates(stated);
    const edited = { ...ratedVat, tax: { ...ratedVat.tax, selfEmployment: { lossesBroughtForward: 100 } } };
    expect(withoutAddedRates(edited, ratedVat, stated).tax).toEqual({
      vat: { flatRateScheme: true },
      selfEmployment: { lossesBroughtForward: 100 },
    });
  });
});

describe("a versions file", () => {
  test.each(["bst", "taxi"])("of a new %s book is stored", async (product) => {
    const book = buildNewBook(startOf(product));
    const version = versionOf({ book, lines: [saleIn(book, 210)], savedAt: "2026-12-22T10:00:00.000Z", message: "First save" });
    const [stored] = await storedVersionsOf(writeHistoryFile([version]));
    const read = await readBookSource(stored.bytes, "v1.zip", { products: PRODUCTS });
    expect(read.lines).toHaveLength(1);
    expect(read.book).not.toHaveProperty("tax");
  });
});
