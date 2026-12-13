// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// hosted-storage-tools.test.js -- the hosted tools that keep a DIYA-GL book refuse a caller without
// Resident Pro and save nothing; the VAT return and accounts tools work out records given in the
// call in memory and write nothing.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";

import { createSession } from "../lib/book-tools.js";
import { HOSTED_OVERRIDES } from "../lib/hosted-tools.js";
import { LINE_EDIT_TOOL_NAMES } from "../lib/hosted-write-tools.js";
import {
  ATTACHED_RECORDS_MAX_CHARACTERS,
  ATTACHED_RECORDS_TOOL_NAMES,
  KEEPS_A_BOOK_TOOL_NAMES,
  withAttachedRecords,
} from "../lib/hosted-storage-tools.js";
import { fakeBookStore } from "./helpers/fake-book-store.js";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "fixtures");
const BASE = "https://ci.submit.diyaccounting.co.uk";
const BOOK_DIR = join(FIXTURES, "brickwork-pro-ltd-vat");
const BOOK_TOML = readFileSync(join(BOOK_DIR, "book.toml"), "utf8");
const LINES_JSONL = readFileSync(join(BOOK_DIR, "lines.jsonl"), "utf8");
const KEEPING = [...LINE_EDIT_TOOL_NAMES, ...KEEPS_A_BOOK_TOOL_NAMES];

const newSession = () => createSession({ credentials: { accessToken: async () => "bearer", idToken: async () => null } });

async function bookZipBase64() {
  const zip = new JSZip();
  zip.file("book.toml", BOOK_TOML);
  zip.file("lines.jsonl", LINES_JSONL);
  return Buffer.from(await zip.generateAsync({ type: "uint8array" })).toString("base64");
}

describe("the hosted tools that keep a DIYA-GL book", () => {
  let store;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it.each(KEEPING)("%s answers a caller without Resident Pro with the upsell and saves nothing", async (name) => {
    store = fakeBookStore({ retention: "sandbox" });
    vi.stubGlobal("fetch", store.fetch);
    const session = newSession();

    const refused = await HOSTED_OVERRIDES[name].handler(session, {}).catch((error) => error);

    expect(refused).toBeInstanceOf(Error);
    expect(refused.code).toBe("records-need-resident-pro");
    expect(refused.message).toMatch(/comes with Resident Pro/);
    expect(refused.message).toContain(`${BASE}/bundles.html`);
    expect(refused.message).toMatch(/Nothing was saved/);
    expect(store.calls.filter((call) => call.method !== "GET")).toEqual([]);
    expect(session.book).toBeFalsy();
  });

  it("checks the entitlement of the set the open book is in, a practice client's included", async () => {
    store = fakeBookStore({ retention: "sandbox" });
    vi.stubGlobal("fetch", store.fetch);
    const entitlementQueries = () =>
      store.fetch.mock.calls
        .map(([url]) => new URL(url))
        .filter((url) => url.pathname === "/api/v1/books")
        .map((url) => url.search);
    const session = newSession();
    session.cloud = { bookId: "book-1", clientId: "client-1", etag: '"e1"' };

    await HOSTED_OVERRIDES.add_sale_line.handler(session, {}).catch((error) => error);
    expect(entitlementQueries()).toEqual(["?only=entitlement&clientId=client-1"]);

    await HOSTED_OVERRIDES.new_book.handler(session, {}).catch((error) => error);
    expect(entitlementQueries()).toEqual(["?only=entitlement&clientId=client-1", "?only=entitlement"]);

    await HOSTED_OVERRIDES.new_book.handler(session, { clientId: "client-2" }).catch((error) => error);
    expect(entitlementQueries()).toEqual([
      "?only=entitlement&clientId=client-1",
      "?only=entitlement",
      "?only=entitlement&clientId=client-2",
    ]);
  });

  it("answers the route's own refusal words and subscriptions page", async () => {
    const refusal = { code: "records-need-resident-pro", message: "The route's words.", subscribeUrl: "/route-page.html" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ entitlement: { retention: "sandbox", refusal } }) })),
    );

    const refused = await HOSTED_OVERRIDES.new_book.handler(newSession(), {}).catch((error) => error);

    expect(refused.code).toBe("records-need-resident-pro");
    expect(refused.message).toMatch(new RegExp(`^The route's words\\. Subscribe at ${BASE}/route-page\\.html\\. Nothing was saved\\.`));
  });

  it("fails when the route answers a tier that keeps nothing without its refusal", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ entitlement: { retention: "sandbox", refusal: null } }) })),
    );

    const failed = await HOSTED_OVERRIDES.new_book.handler(newSession(), {}).catch((error) => error);

    expect(failed.message).toBe("The storage route answered retention sandbox with no refusal");
    expect(failed.code).toBeUndefined();
  });

  it("lets a Resident Pro caller start a DIYA-GL book", async () => {
    store = fakeBookStore();
    vi.stubGlobal("fetch", store.fetch);

    await HOSTED_OVERRIDES.new_book.handler(newSession(), { product: "ltd", businessName: "Brickwork Pro Ltd", yearEnd: "2026-03-31" });

    expect(store.calls.filter((call) => call.method === "PUT")).toHaveLength(1);
  });

  it("leaves the read tools and the four tools that take attached records unguarded", () => {
    for (const name of ["list_books", "open_book", "open_book_link", "download_book_link", "pack", ...ATTACHED_RECORDS_TOOL_NAMES]) {
      expect(KEEPING, name).not.toContain(name);
    }
  });
});

describe("records attached to the VAT return and accounts tools", () => {
  let fetchSpy;

  beforeEach(() => {
    process.env.DIYA_SUBMIT_BASE_URL = BASE;
    process.env.DIY_SUBMIT_BASE_URL = BASE;
    fetchSpy = vi.fn(async () => {
      throw new Error("the attached-records path makes no network call");
    });
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    delete process.env.DIYA_SUBMIT_BASE_URL;
    delete process.env.DIY_SUBMIT_BASE_URL;
    vi.unstubAllGlobals();
  });

  it("works out the VAT return from a book.toml with its lines, writing nothing and opening no book", async () => {
    const session = newSession();

    const answer = await HOSTED_OVERRIDES.derive_vat_return.handler(session, {
      periodEnd: "2025-09-30",
      bookToml: BOOK_TOML,
      linesJsonl: LINES_JSONL,
    });

    expect(answer.periodEnd).toBe("2025-09-30");
    expect(typeof answer.hmrc.vatDueSales).toBe("number");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(session.book).toBeFalsy();
    expect(session.lines).toBeFalsy();
    expect(session.cloud).toBeFalsy();
  });

  it("prepares the VAT return link from a DIYA-GL book zip given as base64, writing nothing", async () => {
    const session = newSession();

    const answer = await HOSTED_OVERRIDES.prepare_vat_return.handler(session, {
      periodEnd: "2025-09-30",
      base64: await bookZipBase64(),
      fileName: "brickwork.diya-gl.zip",
    });

    expect(new URL(answer.link).pathname).toBe("/hmrc/vat/submitVat.html");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(session.book).toBeFalsy();
  });

  it("keeps an HMRC grant a handler sets while it works on the attached records", async () => {
    const session = newSession();
    const grant = { grantId: "grant-1", hmrcAccount: "live" };
    const handler = withAttachedRecords(async (working) => {
      working.hmrcGrant = grant;
      working.product = "ltd";
      return working.book.documentInfo ? "read" : "no book";
    });

    expect(await handler(session, { bookToml: BOOK_TOML, linesJsonl: LINES_JSONL })).toBe("read");

    expect(session.hmrcGrant).toEqual(grant);
    expect(session.book).toBeFalsy();
    expect(session.product).toBeFalsy();
  });

  it("takes the records in each of the four tools' inputs", () => {
    for (const name of ATTACHED_RECORDS_TOOL_NAMES) {
      expect(Object.keys(HOSTED_OVERRIDES[name].inputSchema), name).toEqual(
        expect.arrayContaining(["bookToml", "linesJsonl", "base64", "fileName"]),
      );
    }
  });

  it("refuses records over 6 MB with the website's drop on the VAT and accounts pages", async () => {
    const refused = await HOSTED_OVERRIDES.prepare_vat_return
      .handler(newSession(), { periodEnd: "2025-09-30", base64: "A".repeat(ATTACHED_RECORDS_MAX_CHARACTERS + 4) })
      .catch((error) => error);

    expect(refused.message).toMatch(/over 6 MB/);
    expect(refused.message).toContain(`${BASE}/hmrc/vat/submitVat.html`);
    expect(refused.message).toContain(`${BASE}/companies-house/fileMicroEntityAccounts.html`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("still works out the open book when no records are attached", async () => {
    await expect(HOSTED_OVERRIDES.derive_vat_return.handler(newSession(), { periodEnd: "2025-09-30" })).rejects.toThrow(
      /No book is loaded/,
    );
  });
});
