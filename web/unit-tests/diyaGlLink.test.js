// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { afterEach, describe, expect, test, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { decodeBookFragment } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-link.js";
import {
  bookFragment,
  BOOK_FRAGMENT_MAX_LENGTH,
  bookTexts,
  deflatedJson,
  diyaGlBookAddress,
  inflatedJson,
  keptBookAddress,
} from "../public/lib/diya-gl-link.js";
import { readersSite, savedBookAddress } from "../public/lib/diya-gl-site.js";

const signIn = () => vi.stubGlobal("localStorage", { getItem: (key) => (key === "cognitoIdToken" ? "token" : null) });
afterEach(() => vi.unstubAllGlobals());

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
    const address = await keptBookAddress(KEPT);
    expect(address).toMatch(/^https:\/\/diya-gl\.co\.uk\/ltd\.html#book=[A-Za-z0-9_-]+$/);
    const payload = address.split("#book=")[1];
    expect(JSON.parse(inflateRawSync(Buffer.from(payload, "base64url")).toString("utf8"))).toEqual(KEPT);
    expect(await inflatedJson(payload)).toEqual(KEPT);
  });

  const linesOf = (count) => Array.from({ length: count }, () => ({ lineItemComment: randomBytes(200).toString("hex") }));

  test.each([
    ["signed-out", "https://diya-gl.co.uk/", () => {}],
    ["signed-in", "/accounting/", signIn],
  ])("a %s reader's address carries a book of more than 32,768 characters whole, up to 1,000,000", async (_reader, site, enter) => {
    enter();
    const long = { ...KEPT, book: { ...KEPT.book, lines: linesOf(200) } };
    const [page, payload] = (await keptBookAddress(long)).split("#book=");
    expect(page).toBe(`${site}ltd.html`);
    expect(payload.length).toBeGreaterThan(32768);
    expect(await inflatedJson(payload)).toEqual(long);

    const tooLong = { ...KEPT, book: { ...KEPT.book, lines: linesOf(4000) } };
    expect((await deflatedJson(tooLong)).length).toBeGreaterThan(BOOK_FRAGMENT_MAX_LENGTH);
    expect(await keptBookAddress(tooLong)).toBeNull();
  });

  test("a signed-in reader gets the Accounting area and anyone else diya-gl.co.uk", async () => {
    expect(readersSite()).toBe("https://diya-gl.co.uk/");
    expect(readersSite("https://ci.diya-gl.co.uk")).toBe("https://ci.diya-gl.co.uk/");
    signIn();
    expect(readersSite()).toBe("/accounting/");
    expect(await keptBookAddress(KEPT, { download: "package" })).toMatch(/^\/accounting\/ltd\.html\?download=package#book=/);
    expect(await diyaGlBookAddress("https://ci.diya-gl.co.uk/", TEXTS)).toMatch(/^\/accounting\/ltd\.html#book=/);
  });

  test("a reader whose browser refuses its storage counts as signed out", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
    });
    expect(readersSite()).toBe("https://diya-gl.co.uk/");
  });

  test("compressed JSON reads back, and text that is not compressed JSON is refused", async () => {
    expect(await inflatedJson(await deflatedJson({ a: "ŵ", b: [1, 2] }))).toEqual({ a: "ŵ", b: [1, 2] });
    await expect(inflatedJson("not-deflated-text")).rejects.toThrow();
    await expect(inflatedJson("has spaces")).rejects.toThrow("base64url");
  });

  test("a book opens by its id in the Accounting area, signed in or not, and from outside the site by its whole address", () => {
    expect(savedBookAddress("se", "kept_Book-01")).toBe("/accounting/se.html?open=kept_Book-01");
    expect(savedBookAddress("se", "kept_Book-01", {}, "https://submit.example.test")).toBe(
      "https://submit.example.test/accounting/se.html?open=kept_Book-01",
    );
    signIn();
    expect(savedBookAddress("se", "kept_Book-01")).toBe("/accounting/se.html?open=kept_Book-01");
  });

  test("a kept book's address and a saved book's address carry query parameters in their order", async () => {
    const params = { summary: "vat", from: "2026-01-01", to: "2026-03-31", return: "vat" };
    const address = await keptBookAddress(KEPT, { params });
    expect(address.split("#book=")[0]).toBe("https://diya-gl.co.uk/ltd.html?summary=vat&from=2026-01-01&to=2026-03-31&return=vat");
    expect(await inflatedJson(address.split("#book=")[1])).toEqual(KEPT);
    expect(savedBookAddress("se", "kept_Book-01", { return: "vat", from: "2026-01-01", to: "2026-03-31" })).toBe(
      "/accounting/se.html?open=kept_Book-01&return=vat&from=2026-01-01&to=2026-03-31",
    );
  });

  test("a book link needs both texts", async () => {
    await expect(bookFragment({ toml: "x" })).rejects.toThrow("lines.jsonl");
  });
});
