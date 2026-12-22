// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/vatStatementBookLink.test.js

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { inflatedJson } from "../public/lib/diya-gl-link.js";

const kept = new Map();
vi.mock("../public/lib/book-store.js", () => ({ readBook: async (bookId) => kept.get(bookId) }));

const { bookLink, quickEntryHref, returnParams } = await import("../public/lib/vat-statement.js");

const BOOK = { bookId: "brickwork_Book-01", product: "ltd", book: { format: "diya-gl", product: "ltd", lines: [] } };
const PERIOD = { periodStart: "2026-01-01", periodEnd: "2026-03-31" };

function queryAndBook(href) {
  const [address, payload] = href.split("#book=");
  return { address, payload };
}

describe("the link from the VAT form back to the DIYA-GL book", () => {
  afterEach(() => vi.unstubAllGlobals());

  beforeEach(() => {
    kept.clear();
    kept.set(BOOK.bookId, BOOK);
  });

  test("a fill from the quick entry reopens the quick entry for the form's period, with return=vat and the kept book", async () => {
    const link = await bookLink({ route: "summary-entry", bookId: BOOK.bookId, product: "ltd" }, PERIOD);
    expect(link.text).toBe("Change the figures in your DIYA-GL book");
    expect(link.id).toBe("vatOpenFilledBookLink");
    const { address, payload } = queryAndBook(link.href);
    expect(address).toBe("https://diya-gl.co.uk/ltd.html?summary=vat&from=2026-01-01&to=2026-03-31&return=vat");
    expect(await inflatedJson(payload)).toEqual(BOOK);
  });

  test("any other fill from a book opens the book with return=vat and the form's period", async () => {
    for (const route of ["diya-gl-book", "spreadsheet", "mcp-link"]) {
      const link = await bookLink({ route, bookId: BOOK.bookId, product: "ltd" }, PERIOD);
      expect(link.text, route).toBe("Change the figures in your DIYA-GL book");
      expect(queryAndBook(link.href).address, route).toBe("https://diya-gl.co.uk/ltd.html?return=vat&from=2026-01-01&to=2026-03-31");
    }
  });

  test("the form's period wins over the fill's own, which stands in when the form names none", async () => {
    const fill = { route: "diya-gl-book", bookId: BOOK.bookId, product: "ltd", periodStart: "2025-10-01", periodEnd: "2025-12-31" };
    expect(returnParams(fill, PERIOD)).toEqual({ return: "vat", from: "2026-01-01", to: "2026-03-31" });
    expect(returnParams(fill)).toEqual({ return: "vat", from: "2025-10-01", to: "2025-12-31" });
    expect(returnParams({ route: "summary-entry" })).toEqual({ summary: "vat", return: "vat" });
  });

  test("after filing the link opens the book as it is, with no return parameter", async () => {
    const link = await bookLink({ route: "summary-entry", bookId: BOOK.bookId, product: "ltd" }, { afterFiling: true, ...PERIOD });
    expect(link.id).toBe("filedOpenBookLink");
    expect(link.text).toBe("Open it in your DIYA-GL book");
    expect(link.href.startsWith("https://diya-gl.co.uk/ltd.html#book=")).toBe(true);
  });

  test("a signed-in reader's links open the Accounting area", async () => {
    vi.stubGlobal("localStorage", { getItem: (key) => (key === "cognitoIdToken" ? "token" : null) });
    const link = await bookLink({ route: "diya-gl-book", bookId: BOOK.bookId, product: "ltd" }, PERIOD);
    expect(queryAndBook(link.href).address).toBe("/accounting/ltd.html?return=vat&from=2026-01-01&to=2026-03-31");
    expect(quickEntryHref("se", "2026-01-01", "2026-03-31")).toBe("/accounting/se.html?summary=vat&from=2026-01-01&to=2026-03-31");
  });

  test("a book this browser does not hold opens in the Accounting area by its id, with return=vat and the period before filing", async () => {
    kept.clear();
    const link = await bookLink({ route: "diya-gl-book", bookId: "saved_Book-02", product: "se" }, PERIOD);
    expect(link.href).toBe("/accounting/se.html?open=saved_Book-02&return=vat&from=2026-01-01&to=2026-03-31");
    const filed = await bookLink({ route: "diya-gl-book", bookId: "saved_Book-02", product: "se" }, { afterFiling: true });
    expect(filed.href).toBe("/accounting/se.html?open=saved_Book-02");
  });
});
