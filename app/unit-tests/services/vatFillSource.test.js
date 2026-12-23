// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";

import { MISSING_FILL_SOURCE, TYPED_FILL_SOURCE, VAT_FILL_ROUTES, validatedVatFillSource } from "@app/services/vatFillSource.js";

const SHA = "a".repeat(64);
const PERIOD = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };

describe("validatedVatFillSource", () => {
  test("keeps a spreadsheet fill with its file, version and period", () => {
    const errors = [];
    const fillSource = {
      route: "spreadsheet",
      fileName: "Vatreturns.xlsx",
      fileSha256: SHA,
      diyaGlVersion: "1.2.122",
      periodStart: "2026-01-01",
      periodEnd: "2026-03-31",
    };
    expect(validatedVatFillSource(fillSource, errors, PERIOD)).toEqual(fillSource);
    expect(errors).toEqual([]);
  });

  test("keeps a DIYA-GL book fill with its book id and product", () => {
    for (const product of ["se", "ltd", "bst", "taxi"]) {
      const errors = [];
      const fillSource = { route: "diya-gl-book", fileName: "book.diya-gl.zip", bookId: "kept_Book-01", product, ...PERIOD };
      expect(validatedVatFillSource(fillSource, errors, PERIOD)).toEqual(fillSource);
      expect(errors, product).toEqual([]);
    }
  });

  test("keeps every route the form can send", () => {
    for (const route of VAT_FILL_ROUTES) {
      const errors = [];
      expect(validatedVatFillSource({ route, ...PERIOD }, errors, PERIOD)).toEqual({ route, ...PERIOD });
      expect(errors, route).toEqual([]);
    }
  });

  test("refuses a request with no fill source, and one whose route is typed, naming the reason", () => {
    for (const absent of [undefined, null]) {
      const errors = [];
      expect(validatedVatFillSource(absent, errors, PERIOD)).toBeNull();
      expect(errors).toEqual([MISSING_FILL_SOURCE]);
    }
    const errors = [];
    expect(validatedVatFillSource({ route: "typed" }, errors, PERIOD)).toBeNull();
    expect(errors).toEqual([TYPED_FILL_SOURCE]);
    expect(VAT_FILL_ROUTES).not.toContain("typed");
  });

  test("refuses an unknown route, an unknown field, a bad hash, a missing route and a typed fill with a file", () => {
    const cases = [
      [{ route: "pasted" }, "Invalid fillSource.route"],
      [{ route: "spreadsheet", sheet: "VATQtr1" }, "Unknown fillSource field 'sheet'"],
      [{ route: "spreadsheet", fileSha256: "XYZ" }, "Invalid fillSource.fileSha256"],
      [{ fileName: "a.xlsx" }, "Missing fillSource.route"],
      [{ route: "typed", fileName: "a.xlsx" }, TYPED_FILL_SOURCE],
      [{ route: "spreadsheet", periodEnd: "31/03/2026" }, "Invalid fillSource.periodEnd"],
      [{ route: "diya-gl-book", product: "partnership" }, "Invalid fillSource.product"],
      ["spreadsheet", "Invalid fillSource - must be an object"],
    ];
    for (const [fillSource, message] of cases) {
      const errors = [];
      expect(validatedVatFillSource(fillSource, errors, PERIOD)).toBeNull();
      expect(errors, JSON.stringify(fillSource)).toContain(message);
    }
  });

  test("refuses figures of another period, naming both periods, for each route and each date that differs", () => {
    for (const route of VAT_FILL_ROUTES) {
      const errors = [];
      expect(validatedVatFillSource({ route, periodStart: "2025-10-01", periodEnd: "2025-12-31" }, errors, PERIOD)).toBeNull();
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(
        "the figures for 1 October 2025 to 31 December 2025, but the return is for 1 January 2026 to 31 March 2026",
      );
    }
    for (const other of [
      { periodStart: "2025-12-01" },
      { periodEnd: "2026-04-30" },
      { periodStart: "2026-01-05" },
      { periodEnd: "2026-03-27" },
    ]) {
      const errors = [];
      expect(validatedVatFillSource({ route: "spreadsheet", ...PERIOD, ...other }, errors, PERIOD)).toBeNull();
      expect(errors).toHaveLength(1);
    }
  });

  test("takes a link's figures with no lines within three days of the return's dates, and no other figures", () => {
    for (const near of [{ periodStart: "2026-01-04" }, { periodStart: "2025-12-29" }, { periodEnd: "2026-04-03" }]) {
      const errors = [];
      const fillSource = { route: "mcp-link", figuresOnly: true, ...PERIOD, ...near };
      expect(validatedVatFillSource(fillSource, errors, PERIOD)).toEqual(fillSource);
      expect(errors).toEqual([]);
      for (const route of VAT_FILL_ROUTES) {
        const refused = [];
        expect(validatedVatFillSource({ route, ...PERIOD, ...near }, refused, PERIOD)).toBeNull();
        expect(refused).toHaveLength(1);
      }
    }
    for (const route of ["spreadsheet", "own-spreadsheet"]) {
      const refused = [];
      expect(validatedVatFillSource({ route, figuresOnly: true, ...PERIOD }, refused, PERIOD)).toBeNull();
      expect(refused).toEqual(["Invalid fillSource.figuresOnly"]);
    }
  });

  test("refuses figures that name no whole period, for every route", () => {
    for (const route of VAT_FILL_ROUTES) {
      for (const named of [{}, { periodStart: PERIOD.periodStart }, { periodEnd: PERIOD.periodEnd }]) {
        const errors = [];
        expect(validatedVatFillSource({ route, ...named }, errors, PERIOD)).toBeNull();
        expect(errors).toEqual([expect.stringContaining("does not say which VAT period its figures are for")]);
      }
    }
  });

  test("leaves a return with no usable period of its own to the return's own message", () => {
    for (const period of [{}, { periodStart: "invalid-date", periodEnd: PERIOD.periodEnd }]) {
      const errors = [];
      validatedVatFillSource({ route: "spreadsheet", ...PERIOD }, errors, period);
      expect(errors).toEqual([]);
    }
  });
});
