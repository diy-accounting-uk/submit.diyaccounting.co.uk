// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/diya-gl-link.js
// A DIYA-GL book carried whole in a DIYA-GL app address. The book never reaches a server: the
// fragment stays in the browser. Two forms:
// - a company book for the accounts pages: the JSON { toml, lines }, compressed with deflate-raw, as
//   base64url with no padding, the form the diya-gl package's decodeBookFragment reads;
// - a book Submit keeps in lib/book-store.js: "<product>.html#book=" and the JSON { bookId, product, book },
//   compressed the same way, at most BOOK_FRAGMENT_MAX_LENGTH characters. A book over that length gets no
//   such address; its saved copy opens with "<product>.html?open=<bookId>".
// diya-gl.co.uk inflates every "#book=" and tells the two apart by their keys: "book", or "toml" and "lines".

/** The fragment's name in the address, as in "#book=...". */
export const FRAGMENT_KEY = "book";

function toBase64Url(bytes) {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  // Base64 writes "=" only as padding, which base64url leaves out.
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function fromBase64Url(text) {
  if (typeof text !== "string" || !/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("The text is not base64url.");
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/**
 * The UTF-8 JSON of a value, compressed with deflate-raw, as base64url with no padding.
 * @param {unknown} value
 * @returns {Promise<string>}
 */
export async function deflatedJson(value) {
  const compressed = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return toBase64Url(new Uint8Array(await new Response(compressed).arrayBuffer()));
}

/**
 * The value deflatedJson() wrote; throws when the text is not one.
 * @param {string} text
 * @returns {Promise<unknown>}
 */
export async function inflatedJson(text) {
  const inflated = new Blob([fromBase64Url(text)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await new Response(inflated).arrayBuffer()));
}

/**
 * The fragment that carries a book.
 * @param {{toml: string, lines: string}} texts - the text of book.toml and of lines.jsonl
 * @returns {Promise<string>}
 */
export async function bookFragment({ toml, lines }) {
  if (typeof toml !== "string" || typeof lines !== "string") {
    throw new Error("A book link needs the book.toml text and the lines.jsonl text.");
  }
  return deflatedJson({ toml, lines });
}

/**
 * A book's book.toml and lines.jsonl text, stamped and ordered as the DIYA-GL app writes them.
 * @param {{stampBook: Function, canonicalBookToml: Function, canonicalLinesJsonl: Function}} bundle - the books bundle
 * @param {object} book
 * @param {object[]} lines
 * @returns {{toml: string, lines: string}}
 */
export function bookTexts(bundle, book, lines) {
  const stamped = bundle.stampBook(book);
  return { toml: bundle.canonicalBookToml(stamped), lines: bundle.canonicalLinesJsonl(lines, stamped) };
}

/**
 * The DIYA-GL app address that opens a company book, or with download "package" writes it as a
 * spreadsheet package.
 * @param {string} baseUrl - the DIYA-GL site, DIYA_GL_BASE_URL
 * @param {{toml: string, lines: string}} texts
 * @param {{download?: "package"}} [options]
 * @returns {Promise<string>}
 */
export async function diyaGlBookAddress(baseUrl, texts, { download } = {}) {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const query = download ? `?download=${encodeURIComponent(download)}` : "";
  return `${base}ltd.html${query}#${FRAGMENT_KEY}=${await bookFragment(texts)}`;
}

/** The longest "#book=" payload a link carries, the same cap as the "#books=" hand-off. */
export const BOOK_FRAGMENT_MAX_LENGTH = 32768;

function siteBase(baseUrl) {
  return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
}

/**
 * The address that opens a kept book on diya-gl.co.uk, or with download "package" writes it as its
 * spreadsheet package there; null when the book is over the cap.
 * @param {string} baseUrl - the DIYA-GL site
 * @param {{bookId: string, product: string, book: object}} record - a record of lib/book-store.js
 * @param {{download?: "package", params?: Object<string, string>}} [options] - params go in the query, in order
 * @returns {Promise<string|null>}
 */
export async function keptBookAddress(baseUrl, { bookId, product, book }, { download, params = {} } = {}) {
  const payload = await deflatedJson({ bookId, product, book });
  if (payload.length > BOOK_FRAGMENT_MAX_LENGTH) return null;
  const search = new URLSearchParams({ ...params, ...(download ? { download } : {}) }).toString();
  const query = search ? "?" + search : "";
  return `${siteBase(baseUrl)}${product}.html${query}#${FRAGMENT_KEY}=${payload}`;
}

/**
 * The address that opens a book diya-gl.co.uk saved, by its id.
 * @param {string} baseUrl - the DIYA-GL site
 * @param {string} product - se, ltd, bst or taxi
 * @param {string} bookId
 * @param {Object<string, string>} [params] - more of the query, after the id
 * @returns {string}
 */
export function savedBookAddress(baseUrl, product, bookId, params = {}) {
  return `${siteBase(baseUrl)}${product}.html?${new URLSearchParams({ open: bookId, ...params })}`;
}
