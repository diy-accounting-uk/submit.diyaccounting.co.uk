// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { VAT_FILL_ROUTES, validatedVatFillSource } from "@app/services/vatFillSource.js";

const SHA = "a".repeat(64);

describe("validatedVatFillSource", () => {
  test("keeps a spreadsheet fill with its file, version and period", () => {
    const errors = [];
    const fillSource = {
      route: "spreadsheet",
      fileName: "Vatreturns.xlsx",
      fileSha256: SHA,
      diyaGlVersion: "1.2.119",
      periodStart: "2026-01-01",
      periodEnd: "2026-03-31",
    };
    expect(validatedVatFillSource(fillSource, errors)).toEqual(fillSource);
    expect(errors).toEqual([]);
  });

  test("keeps a DIYA-GL book fill with its book id and product", () => {
    for (const product of ["se", "ltd", "bst", "taxi"]) {
      const errors = [];
      const fillSource = { route: "diya-gl-book", fileName: "book.diya-gl.zip", bookId: "kept_Book-01", product };
      expect(validatedVatFillSource(fillSource, errors)).toEqual(fillSource);
      expect(errors, product).toEqual([]);
    }
  });

  test("keeps every route the form can send", () => {
    for (const route of VAT_FILL_ROUTES) {
      const errors = [];
      expect(validatedVatFillSource({ route }, errors)).toEqual({ route });
      expect(errors, route).toEqual([]);
    }
  });

  test("refuses a request with no fill source, and one whose route is typed, naming the reason", () => {
    for (const absent of [undefined, null]) {
      const errors = [];
      expect(validatedVatFillSource(absent, errors)).toBeNull();
      expect(errors).toEqual([
        "Missing fillSource - the nine boxes fill only from your records, because HMRC does not permit typed figures",
      ]);
    }
    const errors = [];
    expect(validatedVatFillSource({ route: "typed" }, errors)).toBeNull();
    expect(errors).toEqual(["A typed fillSource is refused - HMRC does not permit typed figures in a VAT return"]);
    expect(VAT_FILL_ROUTES).not.toContain("typed");
  });

  test("refuses an unknown route, an unknown field, a bad hash, a missing route and a typed fill with a file", () => {
    const cases = [
      [{ route: "pasted" }, "Invalid fillSource.route"],
      [{ route: "spreadsheet", sheet: "VATQtr1" }, "Unknown fillSource field 'sheet'"],
      [{ route: "spreadsheet", fileSha256: "XYZ" }, "Invalid fillSource.fileSha256"],
      [{ fileName: "a.xlsx" }, "Missing fillSource.route"],
      [{ route: "typed", fileName: "a.xlsx" }, "A typed fillSource is refused - HMRC does not permit typed figures in a VAT return"],
      [{ route: "spreadsheet", periodEnd: "31/03/2026" }, "Invalid fillSource.periodEnd"],
      [{ route: "diya-gl-book", product: "partnership" }, "Invalid fillSource.product"],
      ["spreadsheet", "Invalid fillSource - must be an object"],
    ];
    for (const [fillSource, message] of cases) {
      const errors = [];
      expect(validatedVatFillSource(fillSource, errors)).toBeNull();
      expect(errors, JSON.stringify(fillSource)).toContain(message);
    }
  });
});
