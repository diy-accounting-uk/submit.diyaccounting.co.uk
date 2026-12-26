// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vat-flat-rate.test.js

import { deriveVatReturn } from "@diy-accounting-uk/diya-gl";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { buildNewBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-new-book.js";
import { describe, test, expect, vi } from "vitest";
import { deflateRawSync } from "node:zlib";

import { packageWithFlatRate } from "@app/test-helpers/flatRatePackage.js";
import { declaresFlatRateScheme, flatRateRefusal, withFlatRateScheme } from "@app/services/vatFlatRate.js";

const saved = vi.hoisted(() => []);
vi.mock("../public/lib/book-store.js", async (importOriginal) => ({
  ...(await importOriginal()),
  saveBook: async (book) => saved.push(book),
}));
const { applyVatHandoff, fillVat, readVatSource } = await import("../public/lib/vat-fill.js");
globalThis.window = { location: { pathname: "/records.html", search: "" }, guardOnce: (handler) => handler };
const { bookUploadOf } = await import("../public/records.page.js");
globalThis.longDate = { dayText: (isoDate) => isoDate };

const company = (vat) => ({ entityInformation: { "diya-gl:product": "Company" }, tax: { vat } });
const { book: brickwork, lines } = loadDiyaGlData("mcp/test/fixtures/brickwork-pro-ltd-vat");
const brickworkWith = (vat) => ({ ...brickwork, tax: { ...brickwork.tax, vat: { ...brickwork.tax.vat, ...vat } } });
// The books whose return the library refuses, with the words of the page.
const REFUSED = [
  [
    "names the scheme and no percentage",
    brickworkWith({ flatRateScheme: true }),
    "The book says that BrickWork Pro Ltd is on the VAT Flat Rate Scheme and gives no flat rate percentage, so its VAT return cannot be worked out. Nothing filled.",
  ],
  [
    "gives a percentage and does not name the scheme",
    brickworkWith({ flatRatePercentage: 0.125 }),
    "The book gives a flat rate percentage and does not say whether the business is on the VAT Flat Rate Scheme, so its VAT return cannot be worked out. Nothing filled.",
  ],
];
const PERIOD = { periodStart: "2025-04-01", periodEnd: "2025-06-30" };

function formWith(fields) {
  return {
    boxes: ["vatDueSales"],
    fields,
    fieldValue: (id) => fields[id] ?? "",
    setField: (id, text) => (fields[id] = text),
    figureText: String,
    withoutFinalStop: (text) => text.replace(/\.$/, ""),
    refusal: (text) => new Error(text),
    loadBundle: async () => ({ deriveVatReturn, readBookSource: async (bytes) => JSON.parse(new TextDecoder().decode(bytes)) }),
  };
}

describe("a DIYA-GL book on the VAT Flat Rate Scheme", () => {
  test("declares it by the scheme or, with nothing said of the scheme, by a percentage", () => {
    expect(declaresFlatRateScheme(company({ flatRateScheme: true }))).toBe(true);
    expect(declaresFlatRateScheme(company({ flatRatePercentage: 0.125 }))).toBe(true);
    expect(declaresFlatRateScheme(withFlatRateScheme(company({ standardRate: 0.2 })))).toBe(true);
    for (const book of [
      company({ flatRateScheme: false, flatRatePercentage: 0.125 }),
      company({ standardRate: 0.2 }),
      company(),
      {},
      undefined,
    ]) {
      expect(declaresFlatRateScheme(book)).toBe(false);
    }
  });

  test.each(REFUSED)("that %s fills nothing from a file or the account, and says why", async (_kind, book, words) => {
    const form = formWith({ ...PERIOD });
    const source = { product: "ltd", book, lines };
    const refused = await fillVat({ bundle: { deriveVatReturn }, source, fileName: "book.zip" }, form).catch((error) => error);
    expect(refused.message.startsWith(words), refused.message).toBe(true);
    expect(form.fields).toEqual(PERIOD);
  });

  test.each(REFUSED)("that %s fills nothing from a link that carries it, and keeps no copy", async (_kind, book, words) => {
    const document = { format: "diya-gl", version: 1, product: "ltd", book, lines };
    const carried = { product: "ltd", bookDeflated: deflateRawSync(Buffer.from(JSON.stringify(document), "utf8")).toString("base64url") };
    const handoff = {
      route: "diya-gl-book",
      sourceFileName: "b",
      packageVersion: "4.0.0",
      period: PERIOD,
      figures: { vatDueSales: 1 },
      carried,
    };
    const form = formWith({});
    await expect(applyVatHandoff(handoff, form)).rejects.toThrow(words);
    expect(form.fields).toEqual({});
    expect(saved).toEqual([]);
  });
});

describe("an upload to the account", () => {
  test.each(["bst", "taxi"])("takes a new %s book that states no tax rates, and leaves the book as it is", async (product) => {
    const bundle = await import("../public/lib/books-bundle.js");
    const book = buildNewBook({ product, businessName: "Harbour Bakery", yearEnd: "2027-04-05" });
    const file = new TextEncoder().encode(JSON.stringify({ format: "diya-gl", version: 1, product, book, lines: [] }));
    const { body } = await bookUploadOf(bundle, file, "book.json");
    const saved = await bundle.readBookSource(new Uint8Array(Buffer.from(body.zipBase64, "base64")), "saved.zip");
    expect(saved.book).not.toHaveProperty("tax");
  });
});

describe("spreadsheets on the VAT Flat Rate Scheme", () => {
  const records = {
    workbook: "Vat.xlsx",
    tabs: [
      { sheet: "VATQtr1", periodEnd: "2025-06-30" },
      { sheet: "VATQtr2", periodEnd: "2025-09-30" },
    ],
  };

  test("are refused with the tab of the form's period, before the book is read", async () => {
    const bundle = { flatRateRefusal, flatRateWorkbookOf: async () => records, readBookSource: vi.fn() };
    const source = await readVatSource(bundle, new Uint8Array(), "package.zip");
    expect(bundle.readBookSource).not.toHaveBeenCalled();
    await expect(fillVat({ bundle, source, fileName: "package.zip" }, formWith({ periodEnd: "2025-09-30" }))).rejects.toThrow(
      "Choose the sheet VATQtr2, and G9 as the cell that holds box 1.",
    );
    await expect(fillVat({ bundle, source, fileName: "package.zip" }, formWith({}))).rejects.toThrow("from VATQtr1 to VATQtr5");
  });

  test("on standard VAT are read by the engine", async () => {
    const read = { kind: "package-set" };
    const bundle = { flatRateWorkbookOf: async () => null, readBookSource: async () => read };
    expect(await readVatSource(bundle, new Uint8Array(), "package.zip")).toBe(read);
  });

  test("say what Submit cannot do, that nothing is filled, and what to do now", () => {
    const text = flatRateRefusal({ workbook: "Vatreturns.xlsx", tabs: [] }, "2025-06-30");
    for (const words of [
      "use the VAT Flat Rate Scheme",
      "cannot work out that return from them yet",
      "Nothing filled.",
      "“Your own spreadsheet?”",
      "Vatreturns.xlsx",
      "G9",
    ]) {
      expect(text).toContain(words);
    }
  });
});

describe("a package saved to the account from the records page", () => {
  test.each([
    ["on the scheme declares it", 12.5, true],
    ["at the standard rate says nothing of it", 0, false],
  ])(
    "%s",
    async (_kind, rate, declared) => {
      const bundle = await import("../public/lib/books-bundle.js");
      const { body } = await bookUploadOf(bundle, new Uint8Array(await packageWithFlatRate("ltd", { rate })), "package.zip");
      const { book } = await bundle.readBookSource(new Uint8Array(Buffer.from(body.zipBase64, "base64")), "saved.zip");
      expect(declaresFlatRateScheme(book)).toBe(declared);
    },
    120_000,
  );
});
