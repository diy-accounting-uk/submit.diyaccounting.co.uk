// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/unit-tests/book-places.test.js
// The tag of a DIYA-GL book for each combination of its copies and of what this browser noted, and the save of a
// browser's copy to the account.

import { afterEach, describe, expect, test, vi } from "vitest";
import path from "node:path";
import * as interchange from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-interchange.js";
import { loadDiyaGlData } from "@diy-accounting-uk/diya-gl/dist/app/lib/diya-gl-loader.js";
import { PRODUCTS } from "@diy-accounting-uk/diya-gl/dist/app/lib/products.js";
import { stampBook } from "@diy-accounting-uk/diya-gl/dist/app/lib/provenance.js";
import { isUnsaved, newerCopyOf, placeOf } from "../public/lib/book-places.js";

const fetchWithIdToken = vi.fn();
vi.mock("../public/lib/services/api-client.js", () => ({ fetchWithIdToken: (...args) => fetchWithIdToken(...args) }));
const { bookFileOf, bookOfZip, isAccountBookId, isLaterFormat, latestInAccount, restoreInAccount, saveToAccount } =
  await import("../public/lib/account-save.js");

const BROWSER = { savedAt: "2026-12-22T09:00:00Z" };
const at = (version) => ({ version });
const noted = (fingerprint, version) => ({ fingerprint, version });
const both = { account: at(3), accountState: "read", browser: BROWSER, fingerprint: "now" };

describe("where a DIYA-GL book is", () => {
  test.each([
    ["only the account has it", { account: at(3), accountState: "read" }, "account"],
    ["only this browser has it", { accountState: "read", browser: BROWSER, fingerprint: "now" }, "browser"],
    ["the account has not answered yet", { accountState: "pending", browser: BROWSER, fingerprint: "now" }, "checking"],
    [
      "the account did not answer",
      { accountState: "unread", browser: BROWSER, note: noted("now", 3), fingerprint: "now" },
      "unread-account",
    ],
    ["neither changed since they matched", { ...both, note: noted("now", 3) }, "account"],
    ["the browser's changed", { ...both, note: noted("then", 3) }, "newer-browser"],
    ["the account has a later version", { ...both, note: noted("now", 2) }, "newer-account"],
    ["both changed, before they are compared", { ...both, note: noted("then", 2) }, "compare"],
    ["both changed, and they differ", { ...both, note: noted("then", 2), comparison: "done", accountFingerprint: "theirs" }, "differ"],
    ["both changed, to the same content", { ...both, note: noted("then", 2), comparison: "done", accountFingerprint: "now" }, "account"],
    ["nothing is noted", both, "compare"],
    ["nothing is noted, and the contents match", { ...both, comparison: "done", accountFingerprint: "now" }, "account"],
    ["nothing is noted, and the contents differ", { ...both, comparison: "done", accountFingerprint: "theirs" }, "differ"],
    ["a note with no version", { ...both, note: noted("now", null) }, "compare"],
    [
      "a note with no version, unchanged here, and the contents differ",
      { ...both, note: noted("now", null), comparison: "done", accountFingerprint: "theirs" },
      "newer-account",
    ],
    [
      "a note with no version, changed here, and the account as noted",
      { ...both, note: noted("then", null), comparison: "done", accountFingerprint: "then" },
      "newer-browser",
    ],
    [
      "a note with no version, changed here, and the account changed too",
      { ...both, note: noted("then", null), comparison: "done", accountFingerprint: "theirs" },
      "differ",
    ],
    ["the account's copy could not be read to compare", { ...both, comparison: "failed" }, "unknown"],
    ["the DIYA-GL pages' script gives no fingerprint", { ...both, fingerprint: undefined }, "unknown"],
  ])("%s", (_what, copies, tag) => expect(placeOf(copies)).toBe(tag));

  test("only a copy that the account does not hold is unsaved", () => {
    const tags = ["account", "browser", "newer-browser", "newer-account", "differ", "unread-account", "checking", "unknown", "compare"];
    expect(tags.filter(isUnsaved)).toEqual(["browser", "newer-browser"]);
  });
});

describe("which of two copies that differ is newer", () => {
  const early = { savedAt: "2026-12-21T09:12:00Z" };
  const late = { savedAt: "2026-12-23T14:05:00Z" };
  const note = noted("then", 2);
  test.each([
    ["the browser's was saved later", { account: early, browser: late, note }, "browser"],
    ["the account's was saved later", { account: late, browser: early, note }, "account"],
    ["both have one time", { account: late, browser: late, note }, null],
    ["nothing is noted", { account: early, browser: late, note: null }, null],
    ["the note has no fingerprint", { account: early, browser: late, note: noted(null, 2) }, null],
    ["a copy has no time", { account: { savedAt: undefined }, browser: late, note }, null],
  ])("%s", (_what, copies, newer) => expect(newerCopyOf(copies)).toBe(newer));
});

describe("a save of this browser's copy to the account", () => {
  const BOOK_ID = "11111111-2222-4333-8444-555555555555";
  const { book, lines } = loadDiyaGlData(path.join(process.cwd(), "mcp/test/fixtures/brickwork-pro-ltd-vat"));
  const copy = { product: "ltd", book, lines };
  const bundle = {
    ...interchange,
    stampBook,
    readBookSource: vi.fn((bytes, name) => interchange.readBookSource(bytes, name, { products: PRODUCTS })),
    buildFileReportDocument: () => ({ sheets: {} }),
    productModule: () => ({}),
  };
  const answer = (status, body) => fetchWithIdToken.mockResolvedValue({ ok: status === 200, status, json: async () => body });

  afterEach(() => fetchWithIdToken.mockReset());

  test("a book with the dates of its TOML file reads back from its JSON file with the same lines and days", async () => {
    expect(book.documentInfo.periodCoveredEnd).toBeInstanceOf(Date);
    const read = await bundle.readBookSource(bookFileOf(copy), "book.json");
    expect(read.lines).toHaveLength(lines.length);
    expect(String(read.book.documentInfo.periodCoveredEnd).slice(0, 10)).toBe("2026-03-31");
  });

  test("sends the zip, the period and If-Match, and the zip holds the copy", async () => {
    answer(200, { metadata: { latestVersion: 4 } });
    expect(await saveToAccount(bundle, { bookId: BOOK_ID, copy, etag: "etag-3" })).toEqual({
      result: "saved",
      metadata: { latestVersion: 4 },
    });

    const [address, { method, headers, body }] = fetchWithIdToken.mock.calls[0];
    expect([method, address]).toEqual(["PUT", `/api/v1/diya-gl/${BOOK_ID}`]);
    expect(headers["If-Match"]).toBe('"etag-3"');
    const sent = JSON.parse(body);
    expect(sent).toMatchObject({ product: "ltd", periodCoveredStart: "2025-04-01", periodCoveredEnd: "2026-03-31" });
    expect(sent.title).toBe(book.entityInformation.organizationIdentifier);
    expect((await bookOfZip(bundle, sent.zipBase64)).lines).toHaveLength(lines.length);
  });

  test("the first save of a book sends no If-Match and takes the title given", async () => {
    answer(200, { metadata: {} });
    await saveToAccount(bundle, { bookId: BOOK_ID, copy, title: "Year two" });
    const [, { headers, body }] = fetchWithIdToken.mock.calls[0];
    expect(headers).not.toHaveProperty("If-Match");
    expect(JSON.parse(body).title).toBe("Year two");
  });

  test.each([
    [412, { code: "etag-mismatch" }, "changed-there"],
    [409, { code: "write-conflict" }, "changed-there"],
    [403, { code: "records-need-resident-pro" }, "needs-resident-pro"],
    [403, { code: "book-limit-reached" }, "limit"],
  ])("an answer of %i %j is %s", async (status, body, result) => {
    answer(status, body);
    expect(await saveToAccount(bundle, { bookId: BOOK_ID, copy, etag: "e" })).toEqual({ result });
  });

  test("a copy in a later format than the library writes is not sent", async () => {
    const later = { ...book, documentInfo: { ...book.documentInfo, "diya-gl:formatVersion": "diya-gl/9" } };
    expect([isLaterFormat(bundle, book), isLaterFormat(bundle, later)]).toEqual([false, true]);
    expect(await saveToAccount(bundle, { bookId: BOOK_ID, copy: { ...copy, book: later } })).toEqual({ result: "later-format" });
    expect(fetchWithIdToken).not.toHaveBeenCalled();
  });

  test("a version read from the account is made the newest again with its own zip, and names its number", async () => {
    answer(200, { metadata: {} });
    await saveToAccount(bundle, { bookId: BOOK_ID, copy });
    const { zipBase64 } = JSON.parse(fetchWithIdToken.mock.calls[0][1].body);
    const metadata = { title: "Brickwork Pro", product: "ltd", latestVersion: 4, latestETag: "etag-4", updatedAt: "2026-12-21T09:12:00Z" };
    answer(200, { metadata, zipBase64 });
    const version = await latestInAccount(bundle, BOOK_ID);
    expect(version.content.lines).toHaveLength(lines.length);
    await restoreInAccount({ bookId: BOOK_ID, version, etag: "etag-5" });

    const [address, { headers, body }] = fetchWithIdToken.mock.calls.at(-1);
    expect([address, headers["If-Match"]]).toEqual([`/api/v1/diya-gl/${BOOK_ID}`, '"etag-5"']);
    const sent = JSON.parse(body);
    expect(sent).toMatchObject({ title: "Brickwork Pro", product: "ltd", zipBase64 });
    expect(sent.change).toEqual({ tool: "undo_book_change", restoredVersion: 4 });
    expect(sent).not.toHaveProperty("automatic");
  });

  test("any other answer throws", async () => {
    answer(500, {});
    await expect(saveToAccount(bundle, { bookId: BOOK_ID, copy })).rejects.toThrow("HTTP 500");
  });

  test("the account takes a UUID and no older id", () => {
    expect([BOOK_ID, "Zm9vYmFyYmF6cXV4"].map(isAccountBookId)).toEqual([true, false]);
  });
});
