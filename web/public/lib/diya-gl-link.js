// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/diya-gl-link.js
// A DIYA-GL book carried whole in a DIYA-GL app address. The book never reaches a server: the
// fragment stays in the browser. Two forms:
// - a company book for the accounts pages: the JSON { toml, lines }, compressed with deflate-raw, as
//   base64url with no padding, the form the diya-gl package's decodeBookFragment reads;
// - a book Submit keeps in lib/book-store.js: "<product>.html#book=" and the JSON { bookId, product, book }
//   as base64url of its UTF-8 text, at most BOOK_FRAGMENT_MAX_LENGTH characters. A book over that length
//   gets no such address; its saved copy opens with "<product>.html?open=<bookId>".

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

/**
 * The fragment that carries a book.
 * @param {{toml: string, lines: string}} texts - the text of book.toml and of lines.jsonl
 * @returns {Promise<string>}
 */
export async function bookFragment({ toml, lines }) {
  if (typeof toml !== "string" || typeof lines !== "string") {
    throw new Error("A book link needs the book.toml text and the lines.jsonl text.");
  }
  const compressed = new Blob([JSON.stringify({ toml, lines })]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return toBase64Url(new Uint8Array(await new Response(compressed).arrayBuffer()));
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
 * The address that opens a kept book on diya-gl.co.uk, or null when the book is over the cap.
 * @param {string} baseUrl - the DIYA-GL site
 * @param {{bookId: string, product: string, book: object}} record - a record of lib/book-store.js
 * @returns {string|null}
 */
export function keptBookAddress(baseUrl, { bookId, product, book }) {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({ bookId, product, book })));
  if (payload.length > BOOK_FRAGMENT_MAX_LENGTH) return null;
  return `${siteBase(baseUrl)}${product}.html#${FRAGMENT_KEY}=${payload}`;
}

/**
 * The address that opens a book diya-gl.co.uk saved, by its id.
 * @param {string} baseUrl - the DIYA-GL site
 * @param {string} product - se, ltd, bst or taxi
 * @param {string} bookId
 * @returns {string}
 */
export function savedBookAddress(baseUrl, product, bookId) {
  return `${siteBase(baseUrl)}${product}.html?${new URLSearchParams({ open: bookId })}`;
}
