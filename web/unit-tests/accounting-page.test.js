// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/accounting-page.test.js
// The time left that the Accounting page counts down, and the reader of a file that a DIYA-GL book starts from.

import { describe, expect, test, vi } from "vitest";
import { timeLeftOf } from "../public/accounting.page.js";
import { readBookFile } from "../public/lib/book-store.js";

const SECOND = 1000;
const HOUR = 3600 * SECOND;

describe("the time left until an account deletes a copy", () => {
  test.each([
    [34 * 24 * HOUR + 9 * HOUR + 54 * 60 * SECOND + 51 * SECOND, { days: 34, hours: 9, minutes: 54, seconds: 51 }],
    [24 * HOUR, { days: 1, hours: 0, minutes: 0, seconds: 0 }],
    [24 * HOUR - 1, { days: 0, hours: 23, minutes: 59, seconds: 59 }],
    [0, { days: 0, hours: 0, minutes: 0, seconds: 0 }],
    [-5 * HOUR, { days: 0, hours: 0, minutes: 0, seconds: 0 }],
  ])("%d milliseconds", (milliseconds, left) => expect(timeLeftOf(milliseconds)).toEqual(left));
});

describe("a book read from a file", () => {
  const read = { kind: "package-zip", product: "ltd", book: { entityInformation: {} }, lines: [{ entryNumber: "1" }], workbookSet: {} };
  const bundle = (flatRate) => ({
    readBookSource: vi.fn(async () => read),
    flatRateWorkbookOf: vi.fn(async () => flatRate),
    withFlatRateScheme: vi.fn((book) => ({ ...book, scheme: "flat-rate" })),
  });

  test("gives the kind of file, the product, the book and its lines", async () => {
    const bytes = new Uint8Array([1]);
    const standard = bundle(null);
    expect(await readBookFile(standard, bytes, "company.zip")).toEqual({
      kind: "package-zip",
      product: "ltd",
      book: read.book,
      lines: read.lines,
    });
    expect(standard.readBookSource).toHaveBeenCalledWith(bytes, "company.zip");
  });

  test("marks the book of a spreadsheet that uses the VAT Flat Rate Scheme", async () => {
    const { book } = await readBookFile(bundle({ workbook: "Vatreturns.xlsx" }), new Uint8Array([1]), "company.zip");
    expect(book.scheme).toBe("flat-rate");
  });
});
