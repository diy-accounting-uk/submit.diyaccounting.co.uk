// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/bookLink.js
// A short-lived link that opens one saved version of a DIYA-GL book on diya-gl.co.uk. The token is
// sealed (AES-256-GCM under a key derived from the MCP blob key), so it names the book without
// showing whose storage it sits in, and it carries its own expiry. diya-gl.co.uk fetches the link
// with ?book=<url> and loads the zip it answers.

import { openFor, sealFor } from "./codesSeal.js";

const BOOK_LINK_PURPOSE = "diya-gl-book-link";
export const BOOK_LINK_TTL_SECONDS = 15 * 60;
export const BOOK_LINK_PATH = "/api/v1/book-links/";
const TOKEN_PATTERN = /^v\d+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const MAX_TOKEN_LENGTH = 2048;

/**
 * @param {{ownerPrefix: string, bookId: string, bookCreatedAt: string, version: number}} book - the stored version the
 *   link opens; bookCreatedAt tells the book from a later one saved under the same id
 * @param {{now?: number, ttlSeconds?: number}} [options] - `now` in epoch milliseconds
 * @returns {Promise<{token: string, expiresAt: string}>}
 */
export async function sealBookLink(
  { ownerPrefix, bookId, bookCreatedAt, version },
  { now = Date.now(), ttlSeconds = BOOK_LINK_TTL_SECONDS } = {},
) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  const token = await sealFor(BOOK_LINK_PURPOSE, { ownerPrefix, bookId, bookCreatedAt, version, exp }, BOOK_LINK_PURPOSE);
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

/**
 * @param {unknown} token - as the link carries it
 * @param {{now?: number}} [options] - `now` in epoch milliseconds
 * @returns {Promise<{ok: true, book: {ownerPrefix: string, bookId: string, bookCreatedAt: string, version: number}} | {ok: false, reason: "malformed"|"expired"}>}
 */
export async function openBookLink(token, { now = Date.now() } = {}) {
  if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH || !TOKEN_PATTERN.test(token)) {
    return { ok: false, reason: "malformed" };
  }
  let fields;
  try {
    fields = await openFor(BOOK_LINK_PURPOSE, token, BOOK_LINK_PURPOSE);
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const { ownerPrefix, bookId, bookCreatedAt, version, exp } = fields ?? {};
  const isNamed = [ownerPrefix, bookId, bookCreatedAt].every((value) => typeof value === "string");
  if (!isNamed || !Number.isInteger(version) || !Number.isInteger(exp)) {
    return { ok: false, reason: "malformed" };
  }
  if (exp <= Math.floor(now / 1000)) return { ok: false, reason: "expired" };
  return { ok: true, book: { ownerPrefix, bookId, bookCreatedAt, version } };
}

/**
 * The link on the Submit host, and the diya-gl.co.uk page address that opens it.
 * @param {{submitBaseUrl: string, diyaGlBaseUrl: string, product: string, token: string}} parts
 * @returns {{url: string, openUrl: string}}
 */
export function bookLinkUrls({ submitBaseUrl, diyaGlBaseUrl, product, token }) {
  const url = new URL(`${BOOK_LINK_PATH}${encodeURIComponent(token)}`, submitBaseUrl).toString();
  const page = new URL(`${encodeURIComponent(product)}.html`, diyaGlBaseUrl);
  page.searchParams.set("book", url);
  return { url, openUrl: page.toString() };
}
