// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach } from "vitest";

const { sealBookLink, openBookLink, bookLinkUrls, BOOK_LINK_TTL_SECONDS } = await import("@app/lib/bookLink.js");

const BOOK = {
  ownerPrefix: "users/abc/clients/client-1",
  bookId: "11111111-2222-4333-8444-555555555555",
  bookCreatedAt: "2026-01-01T00:00:00.000Z",
  version: 3,
};
const NOW = Date.parse("2026-12-09T10:00:00Z");

describe("bookLink", () => {
  beforeEach(() => {
    process.env.MCP_OAUTH_BLOB_KEY = "test-mcp-oauth-blob-key-0123456789abcdef";
  });

  test("a sealed link opens to the book version it names until it expires", async () => {
    const { token, expiresAt } = await sealBookLink(BOOK, { now: NOW });

    expect(expiresAt).toBe(new Date(NOW + BOOK_LINK_TTL_SECONDS * 1000).toISOString());
    expect(await openBookLink(token, { now: NOW + 60_000 })).toEqual({ ok: true, book: BOOK });
    expect(await openBookLink(token, { now: NOW + BOOK_LINK_TTL_SECONDS * 1000 })).toEqual({ ok: false, reason: "expired" });
  });

  test("the token does not show whose storage the book sits in", async () => {
    const { token } = await sealBookLink(BOOK, { now: NOW });

    const readable = token
      .split(".")
      .map((part) => Buffer.from(part, "base64url").toString("latin1"))
      .join(" ");
    expect(readable).not.toContain("users/abc");
    expect(readable).not.toContain(BOOK.bookId);
  });

  test("an altered, truncated or foreign token opens to nothing", async () => {
    const { token } = await sealBookLink(BOOK, { now: NOW });
    const parts = token.split(".");
    const flipped = parts[3].startsWith("A") ? `B${parts[3].slice(1)}` : `A${parts[3].slice(1)}`;

    expect(await openBookLink([parts[0], parts[1], parts[2], flipped].join("."), { now: NOW })).toEqual({ ok: false, reason: "malformed" });
    expect(await openBookLink(parts.slice(0, 3).join("."), { now: NOW })).toEqual({ ok: false, reason: "malformed" });
    const shortTag = Buffer.from(parts[2], "base64url").subarray(0, 4).toString("base64url");
    expect(await openBookLink([parts[0], parts[1], shortTag, parts[3]].join("."), { now: NOW })).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(await openBookLink("not a token", { now: NOW })).toEqual({ ok: false, reason: "malformed" });
    expect(await openBookLink(undefined, { now: NOW })).toEqual({ ok: false, reason: "malformed" });

    process.env.MCP_OAUTH_BLOB_KEY = "another-mcp-oauth-blob-key-0123456789abcdef";
    expect(await openBookLink(token, { now: NOW })).toEqual({ ok: false, reason: "malformed" });
  });

  test("the link sits on the Submit host and the page address opens it with ?book=", () => {
    const { url, openUrl } = bookLinkUrls({
      submitBaseUrl: "https://submit.diyaccounting.co.uk/",
      diyaGlBaseUrl: "https://diya-gl.co.uk/",
      product: "ltd",
      token: "v1.aa.bb.cc",
    });

    expect(url).toBe("https://submit.diyaccounting.co.uk/api/v1/book-links/v1.aa.bb.cc");
    const page = new URL(openUrl);
    expect(page.origin + page.pathname).toBe("https://diya-gl.co.uk/ltd.html");
    expect(page.searchParams.get("book")).toBe(url);
  });
});
