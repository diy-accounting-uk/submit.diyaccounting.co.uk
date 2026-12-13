// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/mimeAttachments.js
// The attached files of a raw email (RFC 5322 with MIME parts): each part that carries a file
// name, with its bytes decoded. Nested multiparts and forwarded messages are read too, so a bill
// forwarded as an attachment still gives up its PDF. The message text itself is not a file.

const MAX_DEPTH = 8;

// The message as a byte string (one character per byte), so binary parts keep every byte.
function byteString(raw) {
  return Buffer.isBuffer(raw) ? raw.toString("latin1") : Buffer.from(raw).toString("latin1");
}

function splitHeadersAndBody(text) {
  const match = /\r?\n\r?\n/.exec(text);
  if (!match) return { headerText: text, body: "" };
  return { headerText: text.slice(0, match.index), body: text.slice(match.index + match[0].length) };
}

/**
 * The headers of a part, unfolded, keyed by lower-case name; a repeated header keeps its first value.
 * @param {string} headerText
 * @returns {Object<string, string>}
 */
export function parseHeaders(headerText) {
  const headers = {};
  const unfolded = headerText.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    if (!(name in headers)) headers[name] = line.slice(colon + 1).trim();
  }
  return headers;
}

function decodeCharset(bytes, charset) {
  const label = String(charset || "utf-8").toLowerCase();
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return Buffer.from(bytes).toString("latin1");
  }
}

// RFC 2047 encoded words: =?charset?B?...?= and =?charset?Q?...?=.
export function decodeEncodedWords(value) {
  return String(value ?? "")
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g, (_, charset, encoding, text) => {
      const bytes =
        encoding.toUpperCase() === "B"
          ? Buffer.from(text, "base64")
          : Buffer.from(
              text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (__, hex) => String.fromCharCode(parseInt(hex, 16))),
              "latin1",
            );
      return decodeCharset(bytes, charset);
    });
}

function percentDecode(text, charset) {
  const bytes = Buffer.from(
    text.replace(/%([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16))),
    "latin1",
  );
  return decodeCharset(bytes, charset);
}

/**
 * A structured header's value and parameters, with RFC 2231 continuations and charsets joined:
 * `attachment; filename*0*=UTF-8''a%20b; filename*1=.pdf` gives filename "a b.pdf".
 * @param {string} header
 * @returns {{value: string, params: Object<string, string>}}
 */
export function parseParameterHeader(header) {
  const text = String(header ?? "");
  const parts = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && text[i - 1] !== "\\") quoted = !quoted;
    if (char === ";" && !quoted) {
      parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current);
  const value = parts.shift().trim().toLowerCase();
  const simple = {};
  const extended = {};
  for (const part of parts) {
    const equals = part.indexOf("=");
    if (equals <= 0) continue;
    const key = part.slice(0, equals).trim().toLowerCase();
    let raw = part.slice(equals + 1).trim();
    if (raw.startsWith('"') && raw.endsWith('"')) raw = raw.slice(1, -1).replace(/\\(.)/g, "$1");
    const continuation = /^([^*]+)\*(\d+)(\*?)$/.exec(key);
    const charsetOnly = /^([^*]+)\*$/.exec(key);
    if (continuation) {
      const [, name, index, encoded] = continuation;
      if (!extended[name]) extended[name] = [];
      extended[name].push({ index: Number(index), encoded: encoded === "*", raw });
    } else if (charsetOnly) {
      extended[charsetOnly[1]] = [{ index: 0, encoded: true, raw }];
    } else {
      simple[key] = raw;
    }
  }
  const params = { ...simple };
  for (const [name, pieces] of Object.entries(extended)) {
    pieces.sort((a, b) => a.index - b.index);
    let charset = "utf-8";
    const first = pieces[0];
    if (first.encoded) {
      const match = /^([^']*)'[^']*'(.*)$/.exec(first.raw);
      if (match) {
        charset = match[1] || "utf-8";
        first.raw = match[2];
      }
    }
    params[name] = pieces.map((piece) => (piece.encoded ? percentDecode(piece.raw, charset) : piece.raw)).join("");
  }
  return { value, params };
}

function decodeTransfer(body, encoding) {
  const kind = String(encoding || "7bit")
    .trim()
    .toLowerCase();
  if (kind === "base64") return Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ""), "base64");
  if (kind === "quoted-printable") {
    const decoded = body.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    return Buffer.from(decoded, "latin1");
  }
  return Buffer.from(body, "latin1");
}

function splitMultipart(body, boundary) {
  const delimiter = `--${boundary}`;
  const parts = [];
  const lines = body.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    if (line.trimEnd() === `${delimiter}--`) {
      if (current) parts.push(current.join("\r\n"));
      current = null;
      break;
    }
    if (line.trimEnd() === delimiter) {
      if (current) parts.push(current.join("\r\n"));
      current = [];
      continue;
    }
    if (current) current.push(line);
  }
  if (current) parts.push(current.join("\r\n"));
  return parts;
}

function walk(text, depth, found) {
  if (depth > MAX_DEPTH) return;
  const { headerText, body } = splitHeadersAndBody(text);
  const headers = parseHeaders(headerText);
  const contentType = parseParameterHeader(headers["content-type"] || "text/plain");
  const disposition = parseParameterHeader(headers["content-disposition"] || "");

  if (contentType.value.startsWith("multipart/") && contentType.params.boundary) {
    for (const part of splitMultipart(body, contentType.params.boundary)) walk(part, depth + 1, found);
    return;
  }
  const rawName = disposition.params.filename ?? contentType.params.name ?? null;
  // A forwarded message is read for its own files, whether or not the mail client named it
  // (forward as attachment names it "<subject>.eml"). A named one with no files of its own is
  // kept whole, since the bill may be its text.
  if (contentType.value === "message/rfc822") {
    const before = found.length;
    walk(decodeTransfer(body, headers["content-transfer-encoding"]).toString("latin1"), depth + 1, found);
    if (found.length > before || !rawName) return;
  }
  if (!rawName) return;
  const name = decodeEncodedWords(rawName).trim();
  if (!name) return;
  found.push({
    name,
    mediaType: contentType.value || "application/octet-stream",
    bytes: decodeTransfer(body, headers["content-transfer-encoding"]),
  });
}

/**
 * The attached files of a raw email, in the order they appear.
 * @param {Buffer|Uint8Array|string} raw
 * @returns {Array<{name: string, mediaType: string, bytes: Buffer}>}
 */
export function attachmentsOf(raw) {
  const found = [];
  walk(byteString(raw), 0, found);
  return found;
}

/**
 * The header fields of a raw email, decoded: subject, from.
 * @param {Buffer|Uint8Array|string} raw
 */
export function messageHeadersOf(raw) {
  const headers = parseHeaders(splitHeadersAndBody(byteString(raw)).headerText);
  return { subject: decodeEncodedWords(headers.subject ?? ""), from: decodeEncodedWords(headers.from ?? "") };
}
