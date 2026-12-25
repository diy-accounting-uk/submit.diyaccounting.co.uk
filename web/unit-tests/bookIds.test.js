// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/bookIds.test.js

import { describe, expect, test, vi } from "vitest";
import { deflateRawSync } from "node:zlib";
import { isValidBookId } from "@app/data/s3DiyaGlRepository.js";
import { validatedVatFillSource } from "@app/services/vatFillSource.js";
import { savedBookAddress } from "../public/lib/diya-gl-site.js";

const saved = [];
vi.mock("../public/lib/book-store.js", async (importOriginal) => ({
  ...(await importOriginal()),
  keepBook: async (record) => {
    saved.push(record);
  },
}));

const { newBookId, validBookFields } = await import("../public/lib/book-store.js");
const { applyVatHandoff } = await import("../public/lib/vat-fill.js");
const { filedBook } = await import("../public/lib/receipt-book.js");

// The page's date words (lib/long-date.js on the page); the message's wording is not under test here.
globalThis.longDate = { dayText: (isoDate) => isoDate };

const BOOK = { format: "diya-gl", version: 1, product: "se", book: { entityInformation: {} }, lines: [] };
const BOXES = ["vatDueSales", "netVatDue"];

function deflated(value) {
  return deflateRawSync(Buffer.from(JSON.stringify(value), "utf8")).toString("base64url");
}

function page() {
  const fields = {};
  return {
    fields,
    boxes: BOXES,
    setField: (id, value) => {
      fields[id] = value;
    },
    figureText: (value) => Number(value).toFixed(2),
    loadBundle: async () => ({
      declaresFlatRateScheme: () => false,
      readBookSource: async () => ({ book: {}, lines: [] }),
      deriveVatReturn: async () => ({
        hmrc: { vatDueSales: 100, netVatDue: 100 },
        lines: {},
        notCovered: [],
        leftOut: [],
        sideUnclear: [],
        scheme: "standard",
      }),
    }),
  };
}

function handoff(carried) {
  return {
    route: "summary-entry",
    sourceFileName: "se.diya-gl.zip",
    packageVersion: "4.0.0",
    period: { periodStart: "2026-01-01", periodEnd: "2026-03-31" },
    figures: { vatDueSales: 100, netVatDue: 100 },
    notCovered: [],
    leftOut: [],
    leftOutCount: 0,
    sideUnclear: [],
    sideUnclearCount: 0,
    scheme: "standard",
    carried,
  };
}

describe("the id Submit gives a DIYA-GL book", () => {
  test("is a UUID v4 that the account's book API takes, new each time", () => {
    const ids = Array.from({ length: 50 }, () => newBookId());
    for (const id of ids) expect(isValidBookId(id), id).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a hand-off with a book and no id keeps the book under a new UUID, and the fill and the server's check carry it", async () => {
    saved.length = 0;
    const { fillSource } = await applyVatHandoff(handoff({ product: "se", bookDeflated: deflated(BOOK) }), page());
    expect(isValidBookId(fillSource.bookId)).toBe(true);
    expect(saved).toEqual([expect.objectContaining({ bookId: fillSource.bookId, product: "se", source: "handoff" })]);
    const errors = [];
    expect(validatedVatFillSource(fillSource, errors, fillSource)).toEqual(fillSource);
    expect(errors).toEqual([]);
    expect(filedBook(fillSource)).toEqual({ bookId: fillSource.bookId, product: "se", fileName: "se.diya-gl.zip" });
  });

  test("a UUID that arrives with the book is kept as it is, not re-encoded", async () => {
    saved.length = 0;
    const id = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b";
    const { fillSource } = await applyVatHandoff(handoff({ bookId: id, product: "se", bookDeflated: deflated(BOOK) }), page());
    expect(fillSource.bookId).toBe(id);
    expect(saved[0].bookId).toBe(id);
    expect(savedBookAddress("se", id)).toBe(`/accounting/se.html?open=${id}`);
  });

  test("an older base64url id still passes every check and opens as before", async () => {
    const old = "q2Xk9_TzR-1mVb3hN0aYwA";
    expect(await validBookFields({ bookId: old, product: "se" })).toEqual({ bookId: old, product: "se" });
    const fillSource = {
      route: "diya-gl-book",
      fileName: "book.diya-gl.zip",
      bookId: old,
      product: "se",
      periodStart: "2026-01-01",
      periodEnd: "2026-03-31",
    };
    const errors = [];
    expect(validatedVatFillSource(fillSource, errors, fillSource)).toEqual(fillSource);
    expect(errors).toEqual([]);
    expect(filedBook(fillSource)).toEqual({ bookId: old, product: "se", fileName: "book.diya-gl.zip" });
    expect(savedBookAddress("se", old)).toBe(`/accounting/se.html?open=${old}`);
  });
});
