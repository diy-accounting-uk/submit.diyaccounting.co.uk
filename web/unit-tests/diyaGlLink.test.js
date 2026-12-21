// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, test } from "vitest";
import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { decodeBookFragment } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-link.js";
import {
  BOOK_FRAGMENT_MAX_LENGTH,
  bookFragment,
  bookTexts,
  deflatedJson,
  diyaGlBookAddress,
  inflatedJson,
  keptBookAddress,
  savedBookAddress,
} from "../public/lib/diya-gl-link.js";

const KEPT = {
  bookId: "brickwork_Book-01",
  product: "ltd",
  book: { format: "diya-gl", version: 1, product: "ltd", book: { entityInformation: { name: "Café Ltd" } }, lines: [] },
};

const TEXTS = {
  toml: '[entityInformation]\norganizationIdentifier = "BRAMBLE & CO LTD"\n',
  lines: `${JSON.stringify({ accountMainID: "1200", amount: 1500.25, description: "Café — opening bank" })}\n`,
};

describe("diya-gl-link", () => {
  test("a book's fragment decodes with the diya-gl package's own reader to the same text", async () => {
    const fragment = await bookFragment(TEXTS);
    expect(fragment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeBookFragment(fragment)).toEqual(TEXTS);
  });

  test("a book of many lines still decodes whole", async () => {
    const lines = Array.from({ length: 3000 }, (_, index) =>
      JSON.stringify({ accountMainID: "4000", amount: index, reference: `R${index}` }),
    ).join("\n");
    expect(decodeBookFragment(await bookFragment({ toml: TEXTS.toml, lines }))).toEqual({ toml: TEXTS.toml, lines });
  });

  test("the address opens the company book, or with download package writes the spreadsheet package", async () => {
    const open = await diyaGlBookAddress("https://ci.diya-gl.co.uk/", TEXTS);
    const pack = await diyaGlBookAddress("https://ci.diya-gl.co.uk", TEXTS, { download: "package" });
    expect(open).toMatch(/^https:\/\/ci\.diya-gl\.co\.uk\/ltd\.html#book=[A-Za-z0-9_-]+$/);
    expect(pack).toMatch(/^https:\/\/ci\.diya-gl\.co\.uk\/ltd\.html\?download=package#book=[A-Za-z0-9_-]+$/);
    expect(decodeBookFragment(pack.split("#book=")[1])).toEqual(TEXTS);
  });

  test("the text comes from the stamped book", () => {
    const calls = [];
    const bundle = {
      stampBook: (book) => ({ ...book, stamped: true }),
      canonicalBookToml: (book) => {
        calls.push(book);
        return "toml";
      },
      canonicalLinesJsonl: (lines, book) => {
        calls.push(book);
        return "lines";
      },
    };
    expect(bookTexts(bundle, { entityInformation: {} }, [])).toEqual({ toml: "toml", lines: "lines" });
    expect(calls.every((book) => book.stamped)).toBe(true);
  });

  test("a kept book's address carries { bookId, product, book } compressed with deflate-raw", async () => {
    const address = await keptBookAddress("https://diya-gl.co.uk", KEPT);
    expect(address).toMatch(/^https:\/\/diya-gl\.co\.uk\/ltd\.html#book=[A-Za-z0-9_-]+$/);
    const payload = address.split("#book=")[1];
    expect(JSON.parse(inflateRawSync(Buffer.from(payload, "base64url")).toString("utf8"))).toEqual(KEPT);
    expect(await inflatedJson(payload)).toEqual(KEPT);
  });

  test("a kept book still over the cap after compression gets no address", async () => {
    const lines = Array.from({ length: 200 }, () => ({ lineItemComment: randomBytes(200).toString("hex") }));
    expect(await keptBookAddress("https://diya-gl.co.uk/", { ...KEPT, book: { ...KEPT.book, lines } })).toBeNull();
    expect((await deflatedJson({ ...KEPT, book: { ...KEPT.book, lines } })).length).toBeGreaterThan(BOOK_FRAGMENT_MAX_LENGTH);
  });

  test("compressed JSON reads back, and text that is not compressed JSON is refused", async () => {
    expect(await inflatedJson(await deflatedJson({ a: "ŵ", b: [1, 2] }))).toEqual({ a: "ŵ", b: [1, 2] });
    await expect(inflatedJson("not-deflated-text")).rejects.toThrow();
    await expect(inflatedJson("has spaces")).rejects.toThrow("base64url");
  });

  test("a book diya-gl.co.uk saved opens by its id", () => {
    expect(savedBookAddress("https://diya-gl.co.uk", "se", "kept_Book-01")).toBe("https://diya-gl.co.uk/se.html?open=kept_Book-01");
  });

  test("a kept book's address and a saved book's address carry query parameters in their order", async () => {
    const params = { summary: "vat", from: "2026-01-01", to: "2026-03-31", return: "vat" };
    const address = await keptBookAddress("https://diya-gl.co.uk", KEPT, { params });
    expect(address.split("#book=")[0]).toBe("https://diya-gl.co.uk/ltd.html?summary=vat&from=2026-01-01&to=2026-03-31&return=vat");
    expect(await inflatedJson(address.split("#book=")[1])).toEqual(KEPT);
    expect(savedBookAddress("https://diya-gl.co.uk", "se", "kept_Book-01", { return: "vat", from: "2026-01-01", to: "2026-03-31" })).toBe(
      "https://diya-gl.co.uk/se.html?open=kept_Book-01&return=vat&from=2026-01-01&to=2026-03-31",
    );
  });

  test("a book link needs both texts", async () => {
    await expect(bookFragment({ toml: "x" })).rejects.toThrow("lines.jsonl");
  });
});
