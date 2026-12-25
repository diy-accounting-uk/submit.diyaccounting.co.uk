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
import { reportOfBook } from "@app/services/bookReport.js";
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

      const report = reportOfBook(book, lines);
      expect(report.values).toEqual(buildFileReportDocument(withRates, lines, product, productModule(product)).values);
      expect(book).toEqual(before);
    },
  );

  test.each(["bst", "taxi", "se"])("a rate that a %s book states stands, with its own year's for the rest", async (product) => {
    const book = { ...buildNewBook(startOf(product)), tax: { nationalInsurance: { class4MainRate: 0.5 } } };
    const lines = [saleIn(book, 40000)];
    const stated = buildNewBook(startOf(product), await loadTaxDataForBook(book));
    stated.tax.nationalInsurance.class4MainRate = 0.5;

    const { values } = reportOfBook(book, lines);
    expect(values).toEqual(buildFileReportDocument(stated, lines, product, productModule(product)).values);
    const { tax: _stated, ...unstated } = book;
    expect(values).not.toEqual(reportOfBook(unstated, lines).values);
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
